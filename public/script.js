document.addEventListener('DOMContentLoaded', function() {
    // متغیرهای عمومی
    let currentProjectId = null;
    let branches = [];
    let tags = [];
    let branchToDelete = null;
    
    // المنت‌های DOM - تمام المنت‌ها را اینجا تعریف کنید
    const projectsListEl = document.getElementById('projectsList');
    const projectInfoEl = document.getElementById('projectInfo');
    const branchesListEl = document.getElementById('branchesList');
    const tagsListEl = document.getElementById('tagsList');
    const refSelectEl = document.getElementById('refSelect');
    const switchBtn = document.getElementById('switchBtn');
    const switchMessageEl = document.getElementById('switchMessage');
    const addProjectBtn = document.getElementById('addProjectBtn');
    const addProjectModal = document.getElementById('addProjectModal');
    const addProjectForm = document.getElementById('addProjectForm');
    const closeModalBtns = document.querySelectorAll('.close');
    
    // المنت‌های DOM جدید
    const refreshBtn = document.getElementById('refreshBtn');
    const pullBtn = document.getElementById('pullBtn');
    const createBranchBtn = document.getElementById('createBranchBtn');
    const createBranchForm = document.getElementById('createBranchForm');
    const newBranchNameInput = document.getElementById('newBranchName');
    const startPointInput = document.getElementById('startPoint');
    const submitCreateBranchBtn = document.getElementById('submitCreateBranch');
    const cancelCreateBranchBtn = document.getElementById('cancelCreateBranch');
    const gitActionsMessageEl = document.getElementById('gitActionsMessage');
    const deleteBranchModal = document.getElementById('deleteBranchModal');
    const deleteBranchMessageEl = document.getElementById('deleteBranchMessage');
    const confirmDeleteBranchBtn = document.getElementById('confirmDeleteBranch');
    const forceDeleteCheckbox = document.getElementById('forceDelete');
    
    // API Base URL
    const API_BASE = window.location.hostname === 'localhost' ? 
        'http://localhost:3000/api' : '/api';
    
    // توابع کمکی
    function showAlert(message, type = 'info', element = gitActionsMessageEl) {
        element.textContent = message;
        element.className = `alert ${type}`;
        element.style.display = 'block';
        
        setTimeout(() => {
            element.style.display = 'none';
        }, 5000);
    }
    
    function showNotification(message, type = 'info') {
        // حذف notification قبلی اگر وجود دارد
        const existingNotification = document.querySelector('.notification');
        if (existingNotification) {
            existingNotification.remove();
        }
        
        const notification = document.createElement('div');
        notification.className = `notification ${type}`;
        notification.innerHTML = `
            <div class="d-flex align-items-center justify-content-between">
                <span>${message}</span>
                <button class="btn-close-notification" style="background:none; border:none; font-size:1.2rem; cursor:pointer;">&times;</button>
            </div>
        `;
        
        document.body.appendChild(notification);
        
        // رویداد بستن notification
        notification.querySelector('.btn-close-notification').addEventListener('click', () => {
            notification.remove();
        });
        
        // اتوماتیک بسته شدن بعد از 5 ثانیه
        setTimeout(() => {
            if (notification.parentNode) {
                notification.remove();
            }
        }, 5000);
    }
    
    function showLoading() {
        let overlay = document.querySelector('.loading-overlay');
        if (!overlay) {
            overlay = document.createElement('div');
            overlay.className = 'loading-overlay';
            overlay.innerHTML = '<div class="loading-spinner"></div>';
            document.body.appendChild(overlay);
        }
        overlay.style.display = 'flex';
    }
    
    function hideLoading() {
        const overlay = document.querySelector('.loading-overlay');
        if (overlay) {
            overlay.style.display = 'none';
        }
    }
    
    // بارگیری پروژه‌ها
    async function loadProjects() {
        try {
            const response = await fetch(`${API_BASE}/projects`);
            if (!response.ok) throw new Error('خطا در دریافت پروژه‌ها');
            
            const projects = await response.json();
            renderProjectsList(projects);
            
            if (projects.length > 0 && !currentProjectId) {
                selectProject(projects[0].id);
            }
        } catch (error) {
            console.error('خطا در بارگیری پروژه‌ها:', error);
            if (projectsListEl) {
                projectsListEl.innerHTML = `<div class="alert error">${error.message}</div>`;
            }
        }
    }
    
    // رندر لیست پروژه‌ها
    function renderProjectsList(projects) {
        if (!projectsListEl) {
            console.error('Element projectsListEl not found');
            return;
        }
        
        if (projects.length === 0) {
            projectsListEl.innerHTML = '<p class="text-muted">هیچ پروژه‌ای تعریف نشده است</p>';
            return;
        }
        
        projectsListEl.innerHTML = projects.map(project => `
            <div class="project-item ${currentProjectId === project.id ? 'active' : ''}" 
                 data-id="${project.id}">
                <h4>${project.name}</h4>
                <p>${project.path}</p>
            </div>
        `).join('');
        
        document.querySelectorAll('.project-item').forEach(item => {
            item.addEventListener('click', function() {
                const projectId = this.getAttribute('data-id');
                selectProject(projectId);
            });
        });
    }
    
    // انتخاب یک پروژه
    async function selectProject(projectId) {
        currentProjectId = projectId;
        
        document.querySelectorAll('.project-item').forEach(item => {
            item.classList.toggle('active', item.getAttribute('data-id') == projectId);
        });
        
        try {
            showLoading();
            
            // بارگیری اطلاعات پروژه
            const response = await fetch(`${API_BASE}/project/${projectId}`);
            if (!response.ok) throw new Error('خطا در دریافت اطلاعات پروژه');
            
            const project = await response.json();
            renderProjectInfo(project);
            
            // بارگیری اطلاعات اضافی از فولدر .git
            await loadHeadInfo(projectId);
            
            // بارگیری برنچ‌ها و تگ‌ها
            await loadBranches(projectId);
            await loadTags(projectId);
            
            // بارگیری commitها
            await loadCommits(projectId);
            
            // پر کردن انتخاب‌کننده نسخه
            populateRefSelect();
            
        } catch (error) {
            console.error('خطا در بارگیری اطلاعات پروژه:', error);
            if (projectInfoEl) {
                projectInfoEl.innerHTML = `<div class="alert error">${error.message}</div>`;
            }
            showNotification(`خطا در بارگیری پروژه: ${error.message}`, 'error');
        } finally {
            hideLoading();
        }
    }
    
    // نمایش اطلاعات پروژه
    function renderProjectInfo(project) {
        if (!projectInfoEl) return;
        
        projectInfoEl.innerHTML = `
            <div class="info-item">
                <span class="info-label">نام پروژه:</span>
                <span class="info-value">${project.name}</span>
            </div>
            <div class="info-item">
                <span class="info-label">برنچ فعلی:</span>
                <span class="info-value">${project.currentBranch}</span>
            </div>
            <div class="info-item">
                <span class="info-label">وضعیت:</span>
                <span class="info-value">${project.isClean ? 'تمیز' : 'تغییرات وجود دارد'}</span>
            </div>
            <div class="info-item">
                <span class="info-label">تغییرات:</span>
                <span class="info-value">${project.filesChanged} فایل</span>
            </div>
            ${project.lastCommit ? `
            <div class="info-item">
                <span class="info-label">آخرین کامیت:</span>
                <span class="info-value">${project.lastCommit.hash}</span>
            </div>
            <div class="info-item">
                <span class="info-label">پیام:</span>
                <span class="info-value">${project.lastCommit.message}</span>
            </div>
            ` : ''}
        `;
    }
    
    // بارگیری برنچ‌ها
    async function loadBranches(projectId) {
        try {
            const response = await fetch(`${API_BASE}/project/${projectId}/branches`);
            if (!response.ok) throw new Error('خطا در دریافت برنچ‌ها');
            
            branches = await response.json();
            renderBranchesList();
        } catch (error) {
            console.error('خطا در بارگیری برنچ‌ها:', error);
            if (branchesListEl) {
                branchesListEl.innerHTML = `<div class="alert error">${error.message}</div>`;
            }
        }
    }
    
    // رندر لیست برنچ‌ها با دکمه‌های عمل
    function renderBranchesList() {
        if (!branchesListEl) return;
        
        if (branches.length === 0) {
            branchesListEl.innerHTML = '<p class="text-muted">هیچ برنچی یافت نشد</p>';
            return;
        }
        
        branchesListEl.innerHTML = branches.map(branch => `
            <div class="ref-item ${branch.current ? 'current' : ''}">
                <div class="ref-header">
                    <div>
                        <div class="ref-name">${branch.label}</div>
                        ${branch.remote ? `
                            <div class="remote-info">
                                <i class="fas fa-cloud"></i> از ${branch.remote}
                            </div>
                        ` : ''}
                    </div>
                    <div class="ref-type ${branch.type}">
                        ${branch.type === 'branch' ? 'برنچ' : 
                          branch.type === 'remote-branch' ? 'برنچ ریموت' : 'تگ'}
                    </div>
                </div>
                <div class="ref-commit">${branch.commit ? branch.commit.substring(0, 12) : ''}</div>
                
                ${!branch.current && branch.isLocal ? `
                    <div class="branch-actions">
                        <button class="branch-action-btn switch" data-branch="${branch.name}" data-type="${branch.type}">
                            <i class="fas fa-exchange-alt"></i> سوییچ به این برنچ
                        </button>
                        <button class="branch-action-btn delete" data-branch="${branch.name}">
                            <i class="fas fa-trash-alt"></i> حذف
                        </button>
                    </div>
                ` : ''}
                
                ${!branch.current && branch.isRemote ? `
                    <div class="branch-actions">
                        <button class="branch-action-btn switch" data-branch="${branch.name}" data-type="${branch.type}">
                            <i class="fas fa-code-branch"></i> ایجاد برنچ لوکال و سوییچ
                        </button>
                    </div>
                ` : ''}
            </div>
        `).join('');
        
        // اضافه کردن رویداد به دکمه‌های سوییچ
        document.querySelectorAll('.branch-action-btn.switch').forEach(btn => {
            btn.addEventListener('click', function() {
                const branchName = this.getAttribute('data-branch');
                const branchType = this.getAttribute('data-type');
                switchToBranch(branchName, branchType);
            });
        });
        
        // اضافه کردن رویداد به دکمه‌های حذف
        document.querySelectorAll('.branch-action-btn.delete').forEach(btn => {
            btn.addEventListener('click', function() {
                const branchName = this.getAttribute('data-branch');
                openDeleteBranchModal(branchName);
            });
        });
    }
    
    // بارگیری تگ‌ها
    async function loadTags(projectId) {
        try {
            const response = await fetch(`${API_BASE}/project/${projectId}/tags`);
            if (!response.ok) throw new Error('خطا در دریافت تگ‌ها');
            
            tags = await response.json();
            renderTagsList();
        } catch (error) {
            console.error('خطا در بارگیری تگ‌ها:', error);
            if (tagsListEl) {
                tagsListEl.innerHTML = `<div class="alert error">${error.message}</div>`;
            }
        }
    }
    
    // رندر لیست تگ‌ها با دکمه سوییچ
    function renderTagsList() {
        if (!tagsListEl) return;
        
        if (tags.length === 0) {
            tagsListEl.innerHTML = '<p class="text-muted">هیچ تگی یافت نشد</p>';
            return;
        }
        
        tagsListEl.innerHTML = tags.map(tag => `
            <div class="ref-item">
                <div class="ref-header">
                    <div class="ref-name">${tag.label}</div>
                    <div class="ref-type ${tag.type}">تگ</div>
                </div>
                
                <div class="branch-actions">
                    <button class="branch-action-btn switch" data-tag="${tag.name}" data-type="tag">
                        <i class="fas fa-exchange-alt"></i> سوییچ به این تگ
                    </button>
                </div>
            </div>
        `).join('');
        
        // اضافه کردن رویداد به دکمه‌های سوییچ تگ
        document.querySelectorAll('.branch-action-btn.switch[data-type="tag"]').forEach(btn => {
            btn.addEventListener('click', function() {
                const tagName = this.getAttribute('data-tag');
                switchToTag(tagName);
            });
        });
    }
    
    // پر کردن انتخاب‌کننده نسخه
    function populateRefSelect() {
        if (!refSelectEl) return;
        
        refSelectEl.innerHTML = '<option value="">لطفاً یک نسخه انتخاب کنید</option>';
        
        if (branches.length > 0) {
            const optgroupBranch = document.createElement('optgroup');
            optgroupBranch.label = 'برنچ‌ها';
            branches.forEach(branch => {
                const option = document.createElement('option');
                option.value = `${branch.type}:${branch.name}`;
                option.textContent = `${branch.label} (برنچ)`;
                optgroupBranch.appendChild(option);
            });
            refSelectEl.appendChild(optgroupBranch);
        }
        
        if (tags.length > 0) {
            const optgroupTag = document.createElement('optgroup');
            optgroupTag.label = 'تگ‌ها';
            tags.forEach(tag => {
                const option = document.createElement('option');
                option.value = `${tag.type}:${tag.name}`;
                option.textContent = `${tag.label} (تگ)`;
                optgroupTag.appendChild(option);
            });
            refSelectEl.appendChild(optgroupTag);
        }
    }
    
    // سوییچ به نسخه انتخاب شده از dropdown
    async function switchToRef() {
        if (!refSelectEl) return;
        
        const selectedValue = refSelectEl.value;
        if (!selectedValue) {
            showAlert('لطفاً یک نسخه برای سوییچ انتخاب کنید', 'error');
            return;
        }
        
        const [type, ref] = selectedValue.split(':');
        
        if (!ref || !type) {
            showAlert('مقدار انتخاب شده نامعتبر است', 'error');
            return;
        }
        
        await performSwitch(ref, type);
    }
    
    // سوییچ به برنچ
    async function switchToBranch(branchName, branchType) {
        await performSwitch(branchName, branchType);
    }
    
    // سوییچ به تگ
    async function switchToTag(tagName) {
        await performSwitch(tagName, 'tag');
    }
    
    // اجرای عملیات سوییچ
    async function performSwitch(ref, type) {
        try {
            showLoading();
            
            const response = await fetch(`${API_BASE}/project/${currentProjectId}/switch`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({ ref, type })
            });
            
            if (!response.ok) {
                const error = await response.json();
                throw new Error(error.error || 'خطا در سوییچ به نسخه');
            }
            
            const result = await response.json();
            showNotification(result.message, 'success');
            
            // رفرش اطلاعات پروژه
            await selectProject(currentProjectId);
            
        } catch (error) {
            console.error('خطا در سوییچ نسخه:', error);
            showNotification(`خطا در سوییچ: ${error.message}`, 'error');
        } finally {
            hideLoading();
        }
    }
    
    // Git Pull - دریافت تغییرات
    async function performGitPull() {
        if (!currentProjectId) {
            showAlert('لطفاً ابتدا یک پروژه انتخاب کنید', 'error');
            return;
        }
        
        try {
            showLoading();
            showNotification('در حال دریافت تغییرات از remote...', 'info');
            
            const response = await fetch(`${API_BASE}/project/${currentProjectId}/pull`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({ remote: 'origin' })
            });
            
            if (!response.ok) {
                const error = await response.json();
                throw new Error(error.error || 'خطا در دریافت تغییرات');
            }
            
            const result = await response.json();
            showNotification(result.message, 'success');
            
            // رفرش اطلاعات پروژه
            await selectProject(currentProjectId);
            
        } catch (error) {
            console.error('خطا در Git Pull:', error);
            showNotification(`خطا در دریافت تغییرات: ${error.message}`, 'error');
        } finally {
            hideLoading();
        }
    }
    
    // ایجاد برنچ جدید
    async function createNewBranch() {
        const branchName = newBranchNameInput ? newBranchNameInput.value.trim() : '';
        
        if (!branchName) {
            showAlert('لطفاً نام برنچ را وارد کنید', 'error');
            return;
        }
        
        const startPoint = startPointInput ? startPointInput.value.trim() : '';
        
        try {
            showLoading();
            
            const response = await fetch(`${API_BASE}/project/${currentProjectId}/branch`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({ branchName, startPoint })
            });
            
            if (!response.ok) {
                const error = await response.json();
                throw new Error(error.error || 'خطا در ایجاد برنچ');
            }
            
            const result = await response.json();
            showNotification(result.message, 'success');
            
            // مخفی کردن فرم و پاک کردن فیلدها
            if (createBranchForm) {
                createBranchForm.style.display = 'none';
            }
            if (newBranchNameInput) {
                newBranchNameInput.value = '';
            }
            if (startPointInput) {
                startPointInput.value = '';
            }
            
            // رفرش لیست برنچ‌ها
            await loadBranches(currentProjectId);
            populateRefSelect();
            
        } catch (error) {
            console.error('خطا در ایجاد برنچ:', error);
            showNotification(`خطا در ایجاد برنچ: ${error.message}`, 'error');
        } finally {
            hideLoading();
        }
    }
    
    // باز کردن مودال حذف برنچ
    function openDeleteBranchModal(branchName) {
        branchToDelete = branchName;
        if (deleteBranchMessageEl) {
            deleteBranchMessageEl.textContent = `آیا از حذف برنچ "${branchName}" اطمینان دارید؟`;
        }
        if (forceDeleteCheckbox) {
            forceDeleteCheckbox.checked = false;
        }
        if (deleteBranchModal) {
            deleteBranchModal.style.display = 'flex';
        }
    }
    
    // بستن مودال حذف برنچ
    function closeDeleteBranchModal() {
        if (deleteBranchModal) {
            deleteBranchModal.style.display = 'none';
        }
        branchToDelete = null;
    }
    
    // حذف برنچ
    async function deleteBranch() {
        if (!branchToDelete) return;
        
        const force = forceDeleteCheckbox ? forceDeleteCheckbox.checked : false;
        
        try {
            showLoading();
            
            const response = await fetch(`${API_BASE}/project/${currentProjectId}/branch/${encodeURIComponent(branchToDelete)}`, {
                method: 'DELETE',
                headers: {
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({ force })
            });
            
            if (!response.ok) {
                const error = await response.json();
                throw new Error(error.error || 'خطا در حذف برنچ');
            }
            
            const result = await response.json();
            showNotification(result.message, 'success');
            
            // بستن مودال
            closeDeleteBranchModal();
            
            // رفرش لیست برنچ‌ها
            await loadBranches(currentProjectId);
            populateRefSelect();
            
        } catch (error) {
            console.error('خطا در حذف برنچ:', error);
            showNotification(`خطا در حذف برنچ: ${error.message}`, 'error');
            closeDeleteBranchModal();
        } finally {
            hideLoading();
        }
    }
    
    // تابع برای بارگیری اطلاعات HEAD
    async function loadHeadInfo(projectId) {
        if (!projectId || !projectInfoEl) return;
        
        try {
            const response = await fetch(`${API_BASE}/project/${projectId}/head`);
            if (!response.ok) throw new Error('خطا در دریافت اطلاعات HEAD');
            
            const headInfo = await response.json();
            
            const headInfoElement = document.createElement('div');
            headInfoElement.className = `info-item head-info ${headInfo.isDetached ? 'detached' : ''}`;
            headInfoElement.innerHTML = `
                <span class="info-label">وضعیت HEAD:</span>
                <span class="info-value">${headInfo.isDetached ? 'Detached' : 'On Branch'} - ${headInfo.ref}</span>
            `;
            
            const existingHeadInfo = projectInfoEl.querySelector('.head-info');
            if (existingHeadInfo) {
                existingHeadInfo.replaceWith(headInfoElement);
            } else {
                projectInfoEl.appendChild(headInfoElement);
            }
            
            // نمایش هشدار اگر در حالت detached هستیم
            if (headInfo.isDetached) {
                const warningElement = document.createElement('div');
                warningElement.className = 'detached-warning';
                warningElement.innerHTML = `
                    <i class="fas fa-exclamation-triangle"></i>
                    <span>شما در حالت detached HEAD هستید. برای بازگشت به یک برنچ، به آن سوییچ کنید.</span>
                `;
                
                const existingWarning = document.querySelector('.detached-warning');
                if (existingWarning) {
                    existingWarning.replaceWith(warningElement);
                } else {
                    const firstSection = document.querySelector('.section');
                    if (firstSection) {
                        firstSection.parentNode.insertBefore(warningElement, firstSection);
                    }
                }
            } else {
                // حذف هشدار اگر وجود دارد
                const existingWarning = document.querySelector('.detached-warning');
                if (existingWarning) {
                    existingWarning.remove();
                }
            }
            
        } catch (error) {
            console.error('خطا در بارگیری اطلاعات HEAD:', error);
        }
    }
    
    // تابع برای بارگیری commitها
    async function loadCommits(projectId) {
        if (!projectId) return;
        
        try {
            const response = await fetch(`${API_BASE}/project/${projectId}/commits?limit=10`);
            if (!response.ok) throw new Error('خطا در دریافت commitها');
            
            const commits = await response.json();
            
            let commitsSection = document.querySelector('.commits-section');
            if (!commitsSection) {
                commitsSection = document.createElement('div');
                commitsSection.className = 'section commits-section';
                commitsSection.innerHTML = `
                    <h3><i class="fas fa-history"></i> آخرین commitها</h3>
                    <div class="commits-list" id="commitsList"></div>
                `;
                
                const contentElement = document.querySelector('.content');
                if (contentElement) {
                    contentElement.appendChild(commitsSection);
                }
            }
            
            const commitsListEl = document.getElementById('commitsList');
            if (commits.length === 0) {
                commitsListEl.innerHTML = '<p class="text-muted">هیچ commitی یافت نشد</p>';
            } else {
                commitsListEl.innerHTML = commits.map(commit => `
                    <div class="commit-item">
                        <div class="commit-header">
                            <div class="commit-hash">${commit.hash}</div>
                            <div class="commit-date">${commit.date}</div>
                        </div>
                        <div class="commit-message">${commit.message}</div>
                        <div class="commit-author">${commit.author} &lt;${commit.authorEmail}&gt;</div>
                        ${commit.refs ? `<div class="commit-refs">${commit.refs}</div>` : ''}
                    </div>
                `).join('');
            }
            
        } catch (error) {
            console.error('خطا در بارگیری commitها:', error);
        }
    }
    
    // افزودن پروژه جدید
    async function addProject(name, path) {
        try {
            const response = await fetch(`${API_BASE}/projects`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({ name, path })
            });
            
            if (!response.ok) {
                const error = await response.json();
                throw new Error(error.error || 'خطا در افزودن پروژه');
            }
            
            const result = await response.json();
            showNotification(result.message, 'success');
            
            // بستن مودال
            if (addProjectModal) {
                addProjectModal.style.display = 'none';
            }
            
            // بارگیری مجدد لیست پروژه‌ها
            await loadProjects();
            
        } catch (error) {
            console.error('خطا در افزودن پروژه:', error);
            showNotification(`خطا در افزودن پروژه: ${error.message}`, 'error');
        }
    }
    
    // راه‌اندازی اولیه
    function init() {
        // بارگیری پروژه‌ها
        loadProjects();
        
        // رویداد کلیک برای دکمه‌ها
        if (switchBtn) {
            switchBtn.addEventListener('click', switchToRef);
        }
        
        if (refreshBtn) {
            refreshBtn.addEventListener('click', () => {
                if (currentProjectId) {
                    selectProject(currentProjectId);
                }
            });
        }
        
        if (pullBtn) {
            pullBtn.addEventListener('click', performGitPull);
        }
        
        // مدیریت ایجاد برنچ
        if (createBranchBtn && createBranchForm) {
            createBranchBtn.addEventListener('click', () => {
                createBranchForm.style.display = 'block';
                if (newBranchNameInput) {
                    newBranchNameInput.focus();
                }
            });
        }
        
        if (submitCreateBranchBtn) {
            submitCreateBranchBtn.addEventListener('click', createNewBranch);
        }
        
        if (cancelCreateBranchBtn && createBranchForm) {
            cancelCreateBranchBtn.addEventListener('click', () => {
                createBranchForm.style.display = 'none';
                if (newBranchNameInput) {
                    newBranchNameInput.value = '';
                }
                if (startPointInput) {
                    startPointInput.value = '';
                }
            });
        }
        
        // امکان ایجاد برنچ با Enter
        if (newBranchNameInput) {
            newBranchNameInput.addEventListener('keypress', (e) => {
                if (e.key === 'Enter') {
                    createNewBranch();
                }
            });
        }
        
        if (startPointInput) {
            startPointInput.addEventListener('keypress', (e) => {
                if (e.key === 'Enter') {
                    createNewBranch();
                }
            });
        }
        
        // مدیریت مودال حذف برنچ
        if (confirmDeleteBranchBtn) {
            confirmDeleteBranchBtn.addEventListener('click', deleteBranch);
        }
        
        // بستن مودال‌ها
        document.querySelectorAll('.close').forEach(btn => {
            btn.addEventListener('click', function() {
                const modal = this.closest('.modal');
                if (modal) {
                    modal.style.display = 'none';
                }
            });
        });
        
        // بستن مودال با کلیک خارج از آن
        window.addEventListener('click', (event) => {
            if (event.target.classList.contains('modal')) {
                event.target.style.display = 'none';
            }
        });
        
        // فرم افزودن پروژه
        if (addProjectForm) {
            addProjectForm.addEventListener('submit', (event) => {
                event.preventDefault();
                
                const projectName = document.getElementById('projectName');
                const projectPath = document.getElementById('projectPath');
                
                if (!projectName || !projectPath) {
                    showAlert('لطفاً نام و مسیر پروژه را وارد کنید', 'error');
                    return;
                }
                
                const name = projectName.value.trim();
                const path = projectPath.value.trim();
                
                if (!name || !path) {
                    showAlert('لطفاً نام و مسیر پروژه را وارد کنید', 'error');
                    return;
                }
                
                addProject(name, path);
            });
        }
        
        console.log('✅ سیستم مدیریت نسخه‌های Git راه‌اندازی شد');
    }
    
    // اجرای راه‌اندازی
    init();
});