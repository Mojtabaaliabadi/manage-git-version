const express = require('express');
const cors = require('cors');
const path = require('path');
const fs = require('fs');
const gitManager = require('./git-manager');

const app = express();
const PORT = process.env.PORT || 3000;

// Middleware
app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, '../public')));

// API Routes

// لیست پروژه‌ها
app.get('/api/projects', (req, res) => {
  try {
    const projects = JSON.parse(fs.readFileSync('./projects.json', 'utf8'));
    res.json(projects);
  } catch (error) {
    res.status(500).json({ error: 'خطا در خواندن پروژه‌ها' });
  }
});

// افزودن پروژه جدید
app.post('/api/projects', (req, res) => {
  try {
    const { name, path } = req.body;
    const projects = JSON.parse(fs.readFileSync('./projects.json', 'utf8'));
    
    projects.push({ id: Date.now(), name, path });
    fs.writeFileSync('./projects.json', JSON.stringify(projects, null, 2));
    
    res.json({ success: true, message: 'پروژه با موفقیت افزوده شد' });
  } catch (error) {
    res.status(500).json({ error: 'خطا در افزودن پروژه' });
  }
});

// دریافت اطلاعات پروژه
app.get('/api/project/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const projects = JSON.parse(fs.readFileSync('./projects.json', 'utf8'));
    const project = projects.find(p => p.id == id);
    
    
    if (!project) {
      return res.status(404).json({ error: 'پروژه یافت نشد' });
    }
    
    const info = await gitManager.getProjectInfo(project.path);
    res.json({ ...project, ...info });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Git Pull - بروزرسانی پروژه
app.post('/api/project/:id/pull', async (req, res) => {
  try {
    const { id } = req.params;
    const { remote = 'origin', branch = '' } = req.body;
    
    const projects = JSON.parse(fs.readFileSync('./projects.json', 'utf8'));
    const project = projects.find(p => p.id == id);
    
    if (!project) {
      return res.status(404).json({ error: 'پروژه یافت نشد' });
    }
    
    const result = await gitManager.pullFromRemote(project.path, remote, branch);
    res.json(result);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// دریافت لیست برنچ‌ها
app.get('/api/project/:id/branches', async (req, res) => {
  try {
    const { id } = req.params;
    const projects = JSON.parse(fs.readFileSync('./projects.json', 'utf8'));
    const project = projects.find(p => p.id == id);
    
    if (!project) {
      return res.status(404).json({ error: 'پروژه یافت نشد' });
    }
    
    const branches = await gitManager.getBranches(project.path);
    res.json(branches);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});


// ایجاد برنچ جدید
app.post('/api/project/:id/branch', async (req, res) => {
  try {
    const { id } = req.params;
    const { branchName, startPoint = '' } = req.body;
    
    if (!branchName) {
      return res.status(400).json({ error: 'نام برنچ الزامی است' });
    }
    
    const projects = JSON.parse(fs.readFileSync('./projects.json', 'utf8'));
    const project = projects.find(p => p.id == id);
    
    if (!project) {
      return res.status(404).json({ error: 'پروژه یافت نشد' });
    }
    
    const result = await gitManager.createBranch(project.path, branchName, startPoint);
    res.json(result);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// حذف برنچ
app.delete('/api/project/:id/branch/:branchName', async (req, res) => {
  try {
    const { id, branchName } = req.params;
    const { force = false } = req.body;
    
    const projects = JSON.parse(fs.readFileSync('./projects.json', 'utf8'));
    const project = projects.find(p => p.id == id);
    
    if (!project) {
      return res.status(404).json({ error: 'پروژه یافت نشد' });
    }
    
    const result = await gitManager.deleteBranch(project.path, branchName, force);
    res.json(result);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// دریافت لیست تگ‌ها
app.get('/api/project/:id/tags', async (req, res) => {
  try {
    const { id } = req.params;
    const projects = JSON.parse(fs.readFileSync('./projects.json', 'utf8'));
    const project = projects.find(p => p.id == id);
    
    if (!project) {
      return res.status(404).json({ error: 'پروژه یافت نشد' });
    }
    
    const tags = await gitManager.getTags(project.path);
    res.json(tags);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// سوییچ به نسخه خاص (برنچ یا تگ)
app.post('/api/project/:id/switch', async (req, res) => {
  try {
    const { id } = req.params;
    const { ref, type } = req.body;
    
    const projects = JSON.parse(fs.readFileSync('./projects.json', 'utf8'));
    const project = projects.find(p => p.id == id);
    
    if (!project) {
      return res.status(404).json({ error: 'پروژه یافت نشد' });
    }
    
    const result = await gitManager.switchToRef(project.path, ref, type);
    res.json({ success: true, message: `با موفقیت به ${ref} سوییچ شد`, ...result });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.get('/api/project/:id/head', async (req, res) => {
  try {
    const { id } = req.params;
    const projects = JSON.parse(fs.readFileSync('./projects.json', 'utf8'));
    const project = projects.find(p => p.id == id);
    
    if (!project) {
      return res.status(404).json({ error: 'پروژه یافت نشد' });
    }
    
    const headInfo = await gitManager.getHeadInfo(project.path);
    res.json(headInfo);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// دریافت commitها
app.get('/api/project/:id/commits', async (req, res) => {
  try {
    const { id } = req.params;
    const { limit = 20 } = req.query;
    
    const projects = JSON.parse(fs.readFileSync('./projects.json', 'utf8'));
    const project = projects.find(p => p.id == id);
    
    if (!project) {
      return res.status(404).json({ error: 'پروژه یافت نشد' });
    }
    
    const commits = await gitManager.getCommits(project.path, parseInt(limit));
    res.json(commits);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// بررسی وضعیت فولدر .git
app.get('/api/project/:id/git-status', async (req, res) => {
  try {
    const { id } = req.params;
    const projects = JSON.parse(fs.readFileSync('./projects.json', 'utf8'));
    const project = projects.find(p => p.id == id);
    
    if (!project) {
      return res.status(404).json({ error: 'پروژه یافت نشد' });
    }
    
    const gitStatus = await gitManager.checkGitFolder(project.path);
    res.json(gitStatus);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// شروع سرور
app.listen(PORT, () => {
  console.log(`سرور در حال اجرا در پورت ${PORT}`);
  console.log(`آدرس: http://localhost:${PORT}`);
});