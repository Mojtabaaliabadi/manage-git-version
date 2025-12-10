const simpleGit = require("simple-git");
const fs = require("fs").promises;
const path = require("path");
const os = require("os");

class GitManager {
  constructor() {
    this.gitInstances = {};
    this.debug = true; // حالت دیباگ - برای خطایابی فعال است
  }

  // لاگ کردن برای دیباگ
  log(message, level = "info") {
    if (this.debug) {
      const timestamp = new Date().toLocaleTimeString("fa-IR");
      const prefix = level === "error" ? "❌" : level === "warn" ? "⚠️" : "ℹ️";
      console.log(`[${timestamp}] ${prefix} ${message}`);
    }
  }

  // تبدیل مسیرهای با ~ به مسیر کامل
  resolvePath(inputPath) {
    if (!inputPath || typeof inputPath !== "string") {
      throw new Error("مسیر وارد شده نامعتبر است");
    }

    let resolvedPath = inputPath.trim();

    // جایگزینی ~ با مسیر home directory
    if (resolvedPath.startsWith("~/")) {
      resolvedPath = path.join(os.homedir(), resolvedPath.slice(2));
      this.log(`تبدیل مسیر ~/ به: ${resolvedPath}`);
    }

    // اگر مسیر نسبی است (با / شروع نشده)
    if (!path.isAbsolute(resolvedPath)) {
      // تبدیل به مسیر مطلق نسبت به دایرکتوری جاری
      resolvedPath = path.resolve(process.cwd(), resolvedPath);
      this.log(`تبدیل مسیر نسبی به مطلق: ${resolvedPath}`);
    }

    // نرمال‌سازی مسیر (حذف ../ و ./ اضافی)
    resolvedPath = path.normalize(resolvedPath);

    return resolvedPath;
  }

  // بررسی وجود فولدر .git
  async validateGitRepo(repoPath) {
    const resolvedPath = this.resolvePath(repoPath);

    this.log(`بررسی مخزن Git: ${repoPath}`);
    this.log(`مسیر تبدیل شده: ${resolvedPath}`);

    try {
      // بررسی وجود مسیر اصلی
      let stats;
      try {
        stats = await fs.stat(resolvedPath);
      } catch (error) {
        throw new Error(`مسیر "${resolvedPath}" وجود ندارد: ${error.message}`);
      }

      if (!stats.isDirectory()) {
        throw new Error(`مسیر "${resolvedPath}" یک دایرکتوری نیست`);
      }

      this.log(`✅ مسیر پروژه معتبر است`);

      // بررسی فولدر .git
      const gitPath = path.join(resolvedPath, ".git");
      this.log(`مسیر فولدر .git: ${gitPath}`);

      let gitStats;
      try {
        gitStats = await fs.stat(gitPath);
      } catch (error) {
        // شاید یک bare repository باشد
        const possibleGitFiles = [
          "HEAD",
          "config",
          "description",
          "hooks",
          "info",
          "objects",
          "refs",
        ];
        const files = await fs.readdir(resolvedPath).catch(() => []);
        const foundGitFiles = files.filter((file) =>
          possibleGitFiles.includes(file)
        );

        if (foundGitFiles.length >= 3) {
          this.log(
            `⚠️  ممکن است یک bare repository باشد. فایل‌های Git یافت شد: ${foundGitFiles.join(
              ", "
            )}`
          );
          // برای bare repositories، مسیر خودش فولدر .git است
          return resolvedPath;
        }

        throw new Error(`فولدر .git یافت نشد: ${error.message}`);
      }

      if (!gitStats.isDirectory()) {
        throw new Error(`".git" یک دایرکتوری نیست`);
      }

      this.log(`✅ فولدر .git وجود دارد`);

      // بررسی فایل‌های ضروری
      const requiredFiles = ["HEAD", "config"];
      for (const file of requiredFiles) {
        const filePath = path.join(gitPath, file);
        try {
          await fs.access(filePath);
          this.log(`✅ فایل ${file} وجود دارد`);
        } catch {
          throw new Error(`فایل ضروری "${file}" در .git وجود ندارد`);
        }
      }

      // خواندن فایل HEAD برای اطمینان
      const headContent = await fs.readFile(path.join(gitPath, "HEAD"), "utf8");
      this.log(`📝 محتوای HEAD: ${headContent.trim()}`);

      return resolvedPath;
    } catch (error) {
      this.log(`❌ خطا در بررسی مخزن Git: ${error.message}`, "error");
      throw new Error(
        `مسیر "${repoPath}" یک مخزن Git معتبر نیست: ${error.message}`
      );
    }
  }

  // دریافت نمونه Git برای مسیر مشخص
  getGitInstance(repoPath) {
    const resolvedPath = this.resolvePath(repoPath);

    if (!this.gitInstances[resolvedPath]) {
      this.log(`🔧 ایجاد Git instance برای: ${resolvedPath}`);
      try {
        this.gitInstances[resolvedPath] = simpleGit({
          baseDir: resolvedPath,
          binary: "git",
          maxConcurrentProcesses: 6,
          trimmed: false,
        });
      } catch (error) {
        this.log(`❌ خطا در ایجاد Git instance: ${error.message}`, "error");
        throw error;
      }
    }

    return this.gitInstances[resolvedPath];
  }

  // دریافت اطلاعات پروژه
  async getProjectInfo(repoPath) {
    try {
      this.log(`📊 دریافت اطلاعات پروژه: ${repoPath}`);

      // بررسی و دریافت مسیر معتبر
      const validatedPath = await this.validateGitRepo(repoPath);

      const git = this.getGitInstance(repoPath);

      // دریافت وضعیت فعلی
      const status = await git.status();
      const branchSummary = await git.branch();
      const currentBranch = branchSummary.current;

      // دریافت HEAD
      let headContent = "";
      try {
        const headPath = path.join(validatedPath, ".git", "HEAD");
        headContent = await fs.readFile(headPath, "utf8");
      } catch (error) {
        this.log(`⚠️ خطا در خواندن HEAD: ${error.message}`, "warn");
      }

      // دریافت اطلاعات اضافی
      const tags = await git.tags();
      const log = await git.log({ maxCount: 5 });

      // دریافت اطلاعات remote
      let remotes = [];
      try {
        const remoteList = await git.getRemotes(true);
        remotes = remoteList.map((remote) => ({
          name: remote.name,
          url: remote.refs.fetch || remote.refs.push,
        }));
      } catch (error) {
        this.log(`⚠️ خطا در دریافت remoteها: ${error.message}`, "warn");
      }

      this.log(`✅ اطلاعات پروژه دریافت شد. برنچ فعلی: ${currentBranch}`);

      return {
        currentBranch,
        headContent: headContent.trim(),
        isClean: status.isClean(),
        filesChanged: status.files.length,
        ahead: status.ahead,
        behind: status.behind,
        tagsCount: tags.all.length,
        remotes: remotes,
        lastCommit: log.latest
          ? {
              hash: log.latest.hash.substring(0, 8),
              fullHash: log.latest.hash,
              date: new Date(log.latest.date).toLocaleString("fa-IR"),
              message: log.latest.message,
              author: log.latest.author_name,
              authorEmail: log.latest.author_email,
            }
          : null,
        totalCommits: log.total,
        resolvedPath: validatedPath,
        status: {
          created: status.created.length,
          modified: status.modified.length,
          deleted: status.deleted.length,
          conflicted: status.conflicted.length,
        },
      };
    } catch (error) {
      this.log(`❌ خطا در دریافت اطلاعات پروژه: ${error.message}`, "error");
      throw new Error(`خطا در دریافت اطلاعات پروژه: ${error.message}`);
    }
  }

  // دریافت لیست برنچ‌ها
  async getBranches(repoPath) {
    try {
      this.log(`🌿 دریافت لیست برنچ‌ها: ${repoPath}`);

      await this.validateGitRepo(repoPath);
      const git = this.getGitInstance(repoPath);

      // دریافت لیست برنچ‌ها
      const branchSummary = await git.branch([
        "-a",
        "--format=%(refname:short)|%(objectname:short)|%(HEAD)",
      ]);

      const branches = [];

      // پردازش برنچ‌های لوکال
      Object.keys(branchSummary.branches).forEach((branchName) => {
        const branch = branchSummary.branches[branchName];
        if (!branch.name.startsWith("remotes/")) {
          branches.push({
            name: branch.name,
            displayName: branch.name,
            current: branch.current,
            commit: branch.commit,
            label: branch.name + (branch.current ? " (برنچ فعلی)" : ""),
            type: "branch",
            isLocal: true,
            isRemote: false,
          });
        }
      });

      // پردازش برنچ‌های ریموت
      Object.keys(branchSummary.branches).forEach((branchName) => {
        const branch = branchSummary.branches[branchName];
        if (branch.name.startsWith("remotes/")) {
          const remoteBranchName = branch.name.replace(/^remotes\//, "");
          const [remoteName, ...branchParts] = remoteBranchName.split("/");
          const branchNameOnly = branchParts.join("/");

          branches.push({
            name: remoteBranchName,
            displayName: branchNameOnly,
            remote: remoteName,
            current: false,
            commit: branch.commit,
            label: `${branchNameOnly} (${remoteName})`,
            type: "remote-branch",
            isLocal: false,
            isRemote: true,
          });
        }
      });

      // همچنین از فولدر .git می‌خوانیم
      try {
        const validatedPath = await this.validateGitRepo(repoPath);
        const refsPath = path.join(validatedPath, ".git", "refs", "heads");
        const files = await fs.readdir(refsPath);

        for (const file of files) {
          const existingBranch = branches.find(
            (b) => b.name === file && b.isLocal
          );
          if (!existingBranch) {
            const branchPath = path.join(refsPath, file);
            try {
              const commitHash = (await fs.readFile(branchPath, "utf8")).trim();
              branches.push({
                name: file,
                displayName: file,
                current: false,
                commit: commitHash.substring(0, 8),
                label: `${file} (از فولدر .git)`,
                type: "branch",
                isLocal: true,
                isRemote: false,
                fromGitFolder: true,
              });
            } catch (error) {
              this.log(
                `⚠️ خطا در خواندن برنچ ${file}: ${error.message}`,
                "warn"
              );
            }
          }
        }
      } catch (error) {
        this.log(`⚠️ خطا در خواندن از فولدر refs: ${error.message}`, "warn");
      }

      // مرتب‌سازی: اول برنچ فعلی، سپس برنچ‌های لوکال، سپس ریموت
      branches.sort((a, b) => {
        if (a.current) return -1;
        if (b.current) return 1;
        if (a.isLocal && !b.isLocal) return -1;
        if (!a.isLocal && b.isLocal) return 1;
        return a.name.localeCompare(b.name);
      });

      this.log(`✅ ${branches.length} برنچ دریافت شد`);
      return branches;
    } catch (error) {
      this.log(`❌ خطا در دریافت برنچ‌ها: ${error.message}`, "error");
      throw new Error(`خطا در دریافت برنچ‌ها: ${error.message}`);
    }
  }

  // دریافت لیست تگ‌ها
  async getTags(repoPath) {
    try {
      this.log(`🏷️  دریافت لیست تگ‌ها: ${repoPath}`);

      await this.validateGitRepo(repoPath);
      const git = this.getGitInstance(repoPath);

      const tags = await git.tags();
      const tagList = [];

      // از Git API
      tags.all.forEach((tag) => {
        tagList.push({
          name: tag,
          displayName: tag,
          label: `${tag} (تگ)`,
          type: "tag",
          source: "git-api",
        });
      });

      // همچنین از فولدر .git/refs/tags می‌خوانیم
      try {
        const validatedPath = await this.validateGitRepo(repoPath);
        const tagsPath = path.join(validatedPath, ".git", "refs", "tags");
        const tagFiles = await fs.readdir(tagsPath);

        for (const tagFile of tagFiles) {
          if (!tagList.some((t) => t.name === tagFile)) {
            const tagPath = path.join(tagsPath, tagFile);
            try {
              const tagContent = await fs.readFile(tagPath, "utf8");
              tagList.push({
                name: tagFile,
                displayName: tagFile,
                label: `${tagFile} (تگ از فولدر .git)`,
                type: "tag",
                commit: tagContent.trim().substring(0, 8),
                source: "git-folder",
              });
            } catch (error) {
              // برای تگ‌های annotate شده
              tagList.push({
                name: tagFile,
                displayName: tagFile,
                label: `${tagFile} (تگ annotate شده)`,
                type: "tag",
                source: "git-folder-annotated",
              });
            }
          }
        }
      } catch (error) {
        this.log(`⚠️ خطا در خواندن تگ‌ها از فولدر: ${error.message}`, "warn");
      }

      // مرتب‌سازی بر اساس نام
      tagList.sort((a, b) => b.name.localeCompare(a.name));

      this.log(`✅ ${tagList.length} تگ دریافت شد`);
      return tagList;
    } catch (error) {
      this.log(`❌ خطا در دریافت تگ‌ها: ${error.message}`, "error");
      throw new Error(`خطا در دریافت تگ‌ها: ${error.message}`);
    }
  }

  // دریافت اطلاعات فایل HEAD
  async getHeadInfo(repoPath) {
    try {
      this.log(`📄 دریافت اطلاعات HEAD: ${repoPath}`);

      const validatedPath = await this.validateGitRepo(repoPath);

      const headPath = path.join(validatedPath, ".git", "HEAD");
      const headContent = await fs.readFile(headPath, "utf8");

      let headType = "branch";
      let headRef = "";
      let isDetached = false;

      if (headContent.includes("ref:")) {
        // روی یک برنچ یا تگ هستیم
        const match = headContent.match(/ref:\s+refs\/(heads|tags)\/(.+)/);
        if (match) {
          headType = match[1] === "heads" ? "branch" : "tag";
          headRef = match[2];
        } else {
          // ممکن است ref دیگری باشد
          const refMatch = headContent.match(/ref:\s+refs\/(.+)/);
          if (refMatch) {
            headType = "ref";
            headRef = refMatch[1];
          }
        }
      } else {
        // در حالت detached HEAD هستیم
        headType = "commit";
        headRef = headContent.trim();
        isDetached = true;
      }

      const result = {
        content: headContent.trim(),
        type: headType,
        ref: headRef,
        shortRef: headRef.length > 8 ? headRef.substring(0, 8) : headRef,
        isDetached: isDetached,
        resolvedPath: validatedPath,
      };

      this.log(`✅ اطلاعات HEAD دریافت شد: ${headType} - ${headRef}`);
      return result;
    } catch (error) {
      this.log(`❌ خطا در خواندن اطلاعات HEAD: ${error.message}`, "error");
      throw new Error(`خطا در خواندن اطلاعات HEAD: ${error.message}`);
    }
  }

  // سوییچ به برنچ یا تگ خاص
  async switchToRef(repoPath, ref, type = "branch") {
    try {
      this.log(`🔄 سوییچ به ${ref} (نوع: ${type}): ${repoPath}`);

      await this.validateGitRepo(repoPath);
      const git = this.getGitInstance(repoPath);

      let result;

      if (type === "tag") {
        // سوییچ به تگ (detached HEAD)
        await git.checkout([ref]);
        result = {
          success: true,
          ref,
          type,
          detached: true,
          message: `به تگ "${ref}" سوییچ شد (حالت detached HEAD)`,
        };
      } else if (type === "branch") {
        // سوییچ به برنچ لوکال
        await git.checkout([ref]);
        result = {
          success: true,
          ref,
          type,
          message: `به برنچ "${ref}" سوییچ شد`,
        };
      } else if (type === "remote-branch") {
        // برای برنچ‌های ریموت
        const localBranchName = ref.split("/").pop();

        // ابتدا بررسی می‌کنیم آیا برنچ لوکال با این نام وجود دارد
        try {
          const branchSummary = await git.branch();
          const branchExists = Object.keys(branchSummary.branches).some(
            (name) => name === localBranchName && !name.startsWith("remotes/")
          );

          if (branchExists) {
            // اگر برنچ لوکال وجود دارد، فقط سوییچ می‌کنیم
            await git.checkout([localBranchName]);
            result = {
              success: true,
              ref: localBranchName,
              originalRef: ref,
              type: "branch",
              message: `به برنچ لوکال موجود "${localBranchName}" سوییچ شد`,
            };
          } else {
            // ایجاد برنچ لوکال جدید از ریموت
            await git.checkout(["-b", localBranchName, ref]);
            result = {
              success: true,
              ref: localBranchName,
              originalRef: ref,
              type: "branch",
              message: `برنچ لوکال "${localBranchName}" از "${ref}" ایجاد و سوییچ شد`,
            };
          }
        } catch (error) {
          throw new Error(`خطا در سوییچ به برنچ ریموت: ${error.message}`);
        }
      } else {
        throw new Error(`نوع ref نامعتبر: ${type}`);
      }

      this.log(`✅ ${result.message}`);
      return result;
    } catch (error) {
      this.log(`❌ خطا در سوییچ به ${ref}: ${error.message}`, "error");
      throw new Error(`خطا در سوییچ به ${ref}: ${error.message}`);
    }
  }

  // دریافت لاگ commitها
  async getCommits(repoPath, limit = 20) {
    try {
      this.log(`📜 دریافت ${limit} commit اخیر: ${repoPath}`);

      await this.validateGitRepo(repoPath);
      const git = this.getGitInstance(repoPath);

      const log = await git.log({ maxCount: limit });

      const commits = log.all.map((commit) => ({
        hash: commit.hash.substring(0, 8),
        fullHash: commit.hash,
        date: new Date(commit.date).toLocaleString("fa-IR"),
        message: commit.message.trim(),
        author: commit.author_name,
        authorEmail: commit.author_email,
        refs: commit.refs || "",
        body: commit.body || "",
      }));

      this.log(`✅ ${commits.length} commit دریافت شد`);
      return commits;
    } catch (error) {
      this.log(`❌ خطا در دریافت commitها: ${error.message}`, "error");
      throw new Error(`خطا در دریافت commitها: ${error.message}`);
    }
  }

  // بررسی وضعیت فولدر .git
  async checkGitFolder(repoPath) {
    try {
      this.log(`🔍 بررسی وضعیت فولدر .git: ${repoPath}`);

      const resolvedPath = this.resolvePath(repoPath);

      const gitPath = path.join(resolvedPath, ".git");

      let stats;
      try {
        stats = await fs.stat(gitPath);
      } catch (error) {
        return {
          valid: false,
          message: `فولدر .git یافت نشد: ${error.message}`,
          path: gitPath,
        };
      }

      if (!stats.isDirectory()) {
        return {
          valid: false,
          message: "مسیر .git یک دایرکتوری نیست",
          path: gitPath,
        };
      }

      // بررسی فایل‌های ضروری
      const requiredFiles = ["HEAD", "config", "objects", "refs"];
      const missingFiles = [];
      const fileDetails = [];

      for (const file of requiredFiles) {
        const filePath = path.join(gitPath, file);
        try {
          await fs.access(filePath);
          const fileStats = await fs.stat(filePath);
          fileDetails.push({
            name: file,
            exists: true,
            type: fileStats.isDirectory() ? "directory" : "file",
            size: fileStats.size,
          });
        } catch {
          missingFiles.push(file);
          fileDetails.push({
            name: file,
            exists: false,
            type: "missing",
          });
        }
      }

      // خواندن اطلاعات config
      let configContent = "";
      let configSections = 0;
      try {
        const configPath = path.join(gitPath, "config");
        configContent = await fs.readFile(configPath, "utf8");
        configSections = (configContent.match(/\[[^\]]+\]/g) || []).length;
      } catch (error) {
        this.log(`⚠️ خطا در خواندن config: ${error.message}`, "warn");
      }

      // خواندن فایل HEAD
      let headContent = "";
      try {
        const headPath = path.join(gitPath, "HEAD");
        headContent = await fs.readFile(headPath, "utf8");
      } catch (error) {
        this.log(`⚠️ خطا در خواندن HEAD: ${error.message}`, "warn");
      }

      const result = {
        valid: missingFiles.length === 0,
        message:
          missingFiles.length === 0
            ? "فولدر .git معتبر است"
            : `فایل‌های ضروری گم شده: ${missingFiles.join(", ")}`,
        path: gitPath,
        size: `${(stats.size / 1024).toFixed(2)} KB`,
        configSections: configSections,
        headContent: headContent.trim(),
        missingFiles: missingFiles,
        fileDetails: fileDetails,
        isBare: false,
      };

      this.log(`✅ بررسی فولدر .git کامل شد: ${result.message}`);
      return result;
    } catch (error) {
      this.log(`❌ خطا در بررسی فولدر .git: ${error.message}`, "error");
      return {
        valid: false,
        message: `خطا در بررسی فولدر .git: ${error.message}`,
        error: error.message,
      };
    }
  }

  // دریافت وضعیت فعلی Git
  async getStatus(repoPath) {
    try {
      this.log(`📈 دریافت وضعیت Git: ${repoPath}`);

      await this.validateGitRepo(repoPath);
      const git = this.getGitInstance(repoPath);

      const status = await git.status();

      const result = {
        current: status.current,
        tracking: status.tracking,
        isClean: status.isClean(),
        files: {
          created: status.created,
          modified: status.modified,
          deleted: status.deleted,
          conflicted: status.conflicted,
          renamed: status.renamed.map((r) => ({ from: r.from, to: r.to })),
        },
        counts: {
          created: status.created.length,
          modified: status.modified.length,
          deleted: status.deleted.length,
          conflicted: status.conflicted.length,
          renamed: status.renamed.length,
          total: status.files.length,
        },
        ahead: status.ahead,
        behind: status.behind,
        notAdded: status.not_added,
        staged: {
          modified:
            status.staged && status.staged.modified
              ? status.staged.modified
              : [],
          added:
            status.staged && status.staged.added ? status.staged.added : [],
        },
      };

      this.log(`✅ وضعیت Git دریافت شد. برنچ فعلی: ${result.current}`);
      return result;
    } catch (error) {
      this.log(`❌ خطا در دریافت وضعیت Git: ${error.message}`, "error");
      throw new Error(`خطا در دریافت وضعیت Git: ${error.message}`);
    }
  }

  // ایجاد برنچ جدید
  async createBranch(repoPath, branchName, startPoint = "") {
    try {
      this.log(
        `🌱 ایجاد برنچ جدید: ${branchName} (از: ${startPoint || "فعلی"})`
      );

      await this.validateGitRepo(repoPath);
      const git = this.getGitInstance(repoPath);

      const args = ["-b", branchName];
      if (startPoint) {
        args.push(startPoint);
      }

      await git.checkout(args);

      this.log(`✅ برنچ "${branchName}" ایجاد شد`);
      return {
        success: true,
        branchName: branchName,
        startPoint: startPoint || "current",
        message: `برنچ "${branchName}" ایجاد شد`,
      };
    } catch (error) {
      this.log(`❌ خطا در ایجاد برنچ ${branchName}: ${error.message}`, "error");
      throw new Error(`خطا در ایجاد برنچ ${branchName}: ${error.message}`);
    }
  }

  // حذف برنچ
  async deleteBranch(repoPath, branchName, force = false) {
    try {
      this.log(`🗑️  حذف برنچ: ${branchName} (force: ${force})`);

      await this.validateGitRepo(repoPath);
      const git = this.getGitInstance(repoPath);

      const args = ["-d"];
      if (force) {
        args[0] = "-D"; // حذف اجباری
      }
      args.push(branchName);

      await git.branch(args);

      this.log(`✅ برنچ "${branchName}" حذف شد`);
      return {
        success: true,
        branchName: branchName,
        force: force,
        message: `برنچ "${branchName}" حذف شد`,
      };
    } catch (error) {
      this.log(`❌ خطا در حذف برنچ ${branchName}: ${error.message}`, "error");
      throw new Error(`خطا در حذف برنچ ${branchName}: ${error.message}`);
    }
  }

  // دریافت remoteها
  async getRemotes(repoPath) {
    try {
      this.log(`🌐 دریافت لیست remoteها: ${repoPath}`);

      await this.validateGitRepo(repoPath);
      const git = this.getGitInstance(repoPath);

      const remotes = await git.getRemotes(true);

      const result = remotes.map((remote) => ({
        name: remote.name,
        fetch: remote.refs.fetch,
        push: remote.refs.push,
        isActive: true,
      }));

      this.log(`✅ ${result.length} remote دریافت شد`);
      return result;
    } catch (error) {
      this.log(`❌ خطا در دریافت remoteها: ${error.message}`, "error");
      throw new Error(`خطا در دریافت remoteها: ${error.message}`);
    }
  }

  // گرفتن pull از remote
  async pullFromRemote(repoPath, remote = "origin", branch = "") {
    try {
      this.log(`⬇️  دریافت تغییرات از ${remote}/${branch || "current"}`);

      await this.validateGitRepo(repoPath);
      const git = this.getGitInstance(repoPath);

      const options = {};
      if (branch) {
        options[remote] = branch;
      }

      const result = await git.pull(remote, branch, options);

      this.log(`✅ تغییرات دریافت شد: ${result.summary.changes}`);
      return {
        success: true,
        summary: result.summary,
        files: result.files,
        message: `تغییرات از ${remote}/${branch || "current"} دریافت شد`,
      };
    } catch (error) {
      this.log(`❌ خطا در دریافت تغییرات: ${error.message}`, "error");
      throw new Error(`خطا در دریافت تغییرات: ${error.message}`);
    }
  }

  // دیباگ مسیر
  async debugPath(repoPath) {
    try {
      this.log(`🐛 دیباگ مسیر: ${repoPath}`);

      const resolvedPath = this.resolvePath(repoPath);
      const result = {
        input: repoPath,
        resolved: resolvedPath,
        homeDir: os.homedir(),
        currentDir: process.cwd(),
        exists: false,
        isDirectory: false,
        gitExists: false,
        gitPath: path.join(resolvedPath, ".git"),
      };

      // بررسی مسیر اصلی
      try {
        const stats = await fs.stat(resolvedPath);
        result.exists = true;
        result.isDirectory = stats.isDirectory();
      } catch (error) {
        result.error = error.message;
      }

      // بررسی فولدر .git
      if (result.exists && result.isDirectory) {
        try {
          const gitStats = await fs.stat(result.gitPath);
          result.gitExists = true;
          result.gitIsDirectory = gitStats.isDirectory();

          // خواندن فایل‌های .git
          try {
            const gitFiles = await fs.readdir(result.gitPath);
            result.gitFiles = gitFiles;
          } catch (error) {
            result.gitFilesError = error.message;
          }
        } catch (error) {
          result.gitError = error.message;
        }
      }

      this.log(`✅ دیباگ کامل شد`);
      return result;
    } catch (error) {
      this.log(`❌ خطا در دیباگ: ${error.message}`, "error");
      throw new Error(`خطا در دیباگ مسیر: ${error.message}`);
    }
  }

  async getRemotes(repoPath) {
    try {
      this.log(`🌐 دریافت لیست remoteها: ${repoPath}`);

      await this.validateGitRepo(repoPath);
      const git = this.getGitInstance(repoPath);

      const remotes = await git.getRemotes(true);

      const result = remotes.map((remote) => ({
        name: remote.name,
        fetch: remote.refs.fetch,
        push: remote.refs.push,
      }));

      this.log(`✅ ${result.length} remote دریافت شد`);
      return result;
    } catch (error) {
      this.log(`❌ خطا در دریافت remoteها: ${error.message}`, "error");
      throw new Error(`خطا در دریافت remoteها: ${error.message}`);
    }
  }

  // دریافت اطلاعات یک remote خاص
  async getRemoteInfo(repoPath, remoteName = "origin") {
    try {
      this.log(`📡 دریافت اطلاعات remote: ${remoteName}`);

      await this.validateGitRepo(repoPath);
      const git = this.getGitInstance(repoPath);

      const remotes = await git.getRemotes(true);
      const remote = remotes.find((r) => r.name === remoteName);

      if (!remote) {
        throw new Error(`remote "${remoteName}" یافت نشد`);
      }

      // دریافت URLهای fetch و push
      const result = {
        name: remote.name,
        fetch: remote.refs.fetch,
        push: remote.refs.push,
      };

      this.log(`✅ اطلاعات remote ${remoteName} دریافت شد`);
      return result;
    } catch (error) {
      this.log(`❌ خطا در دریافت اطلاعات remote: ${error.message}`, "error");
      throw new Error(`خطا در دریافت اطلاعات remote: ${error.message}`);
    }
  }
}

module.exports = new GitManager();
