const { get, post, request } = require('./request');

/**
 * 后端接口封装。字段契约与 server/src/chat 一致。
 */
const api = {
  // 群列表：返回 [{ groupId, name, projectId, unread, lastMessage }]
  listGroups() {
    return get('/chat/groups');
  },

  // 拉取群消息：after 增量轮询 / before 翻页
  listMessages(groupId, params) {
    return get(`/chat/groups/${groupId}/messages`, params);
  },

  // 发送文本消息
  sendText(groupId, content) {
    return post('/chat/messages', { groupId, type: 'TEXT', content });
  },

  // 发送工单卡片（T06 接入）
  sendCard(groupId, refTaskId) {
    return post('/chat/messages', { groupId, type: 'ORDER_CARD', refTaskId });
  },

  // 未读数
  unread(groupId) {
    return get(`/chat/groups/${groupId}/unread`);
  },

  // 标记已读
  markRead(groupId, messageId) {
    return post(`/chat/groups/${groupId}/read`, { groupId, messageId });
  },

  // 上传图片并发送媒体消息
  sendImage(groupId, filePath) {
    return new Promise((resolve, reject) => {
      wx.uploadFile({
        url: `${require('./config').BASE_URL}/chat/messages/media`,
        filePath,
        name: 'file',
        formData: { groupId: String(groupId), type: 'IMAGE' },
        success: (res) => {
          try {
            const body = JSON.parse(res.data);
            resolve(body);
          } catch (e) {
            reject(new Error('上传响应解析失败'));
          }
        },
        fail: (err) => reject(new Error(err.errMsg || '上传失败')),
      });
    });
  },

  // ===================== 工单（T06） =====================

  // @面板：返回 { roles, actions, todos }
  getPanel(groupId) {
    return get('/tasks/panel', { groupId });
  },

  // 创建单据（草稿）
  createTask(data) {
    return post('/tasks', data);
  },

  // 单据列表
  listTasks(params) {
    return get('/tasks', params);
  },

  // 「我的」页：与我相关的工单。scope: ACTIVE 活跃 / HISTORY 已完成
  listMyTasks(scope) {
    return get('/tasks/mine', { scope });
  },

  // 「我的」页：所属单位组织架构（单位 + 部门树 + 成员）
  getOrgTree() {
    return get('/org/tree');
  },

  // 单据详情
  getTask(id) {
    return get(`/tasks/${id}`);
  },

  // 提交（进入审批/签署中）
  submitTask(id) {
    return post(`/tasks/${id}/submit`, {});
  },

  // 审批（通过/驳回）
  approveTask(id, role, approve, comment) {
    return post(`/tasks/${id}/approve`, { role, approve, comment });
  },

  // 撤回
  withdrawTask(id) {
    return post(`/tasks/${id}/withdraw`, {});
  },

  // 签名
  signTask(id, role, imageKey) {
    return post(`/tasks/${id}/sign`, { role, imageKey });
  },

  // 完成签署
  completeTask(id) {
    return post(`/tasks/${id}/complete`, {});
  },

  // 单据③ 新增/更新自己的段落
  upsertSegment(id, content) {
    return post(`/tasks/${id}/segments`, { content });
  },

  // 更新段落（越权拒绝）
  updateSegment(segmentId, content) {
    return request({ url: `/tasks/segments/${segmentId}`, method: 'PUT', data: { content } });
  },

  // 上传签名图，返回 { key }
  uploadSignature(filePath) {
    return new Promise((resolve, reject) => {
      wx.uploadFile({
        url: `${require('./config').BASE_URL}/tasks/signatures/upload`,
        filePath,
        name: 'file',
        success: (res) => {
          try {
            resolve(JSON.parse(res.data));
          } catch (e) {
            reject(new Error('上传响应解析失败'));
          }
        },
        fail: (err) => reject(new Error(err.errMsg || '上传失败')),
      });
    });
  },

  // ===================== 免费工单 / 定时工单（B 线，T07） =====================

  // 项目管理员手动派发免费工单：传 groupId 时工单归属该群（待班长确认）。
  generateManualTask(data) {
    return post('/schedule/tasks/manual', data);
  },

  // 维修班长确认并正式派发（PENDING_CONFIRM → IN_PROGRESS）。
  confirmTask(id) {
    return post(`/schedule/tasks/${id}/confirm`, {});
  },

  // 上传单据附件（图片/录像/盖章件）
  uploadAttachment(taskId, kind, filePath, segmentId) {
    return new Promise((resolve, reject) => {
      const formData = { kind };
      if (segmentId) formData.segmentId = String(segmentId);
      wx.uploadFile({
        url: `${require('./config').BASE_URL}/tasks/${taskId}/attachments`,
        filePath,
        name: 'file',
        formData,
        success: (res) => {
          try {
            resolve(JSON.parse(res.data));
          } catch (e) {
            reject(new Error('上传响应解析失败'));
          }
        },
        fail: (err) => reject(new Error(err.errMsg || '上传失败')),
      });
    });
  },
};

module.exports = api;
