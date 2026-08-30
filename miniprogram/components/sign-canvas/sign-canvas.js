/**
 * 手写签名组件：canvas 手写 → 导出 PNG 临时文件 → 触发 signsubmit 事件。
 * 用法：
 *   <sign-canvas visible="{{signVisible}}" bind:signsubmit="onSignSubmit" bind:close="closeSign" />
 */
Component({
  properties: {
    visible: {
      type: Boolean,
      value: false,
    },
  },

  data: {
    canvasW: 0,
    canvasH: 0,
    drawing: false,
    hasStroke: false,
  },

  lifetimes: {
    ready() {
      // 延迟初始化 canvas 尺寸。
      setTimeout(() => this.initCanvas(), 50);
    },
  },

  observers: {
    visible(v) {
      if (v) {
        setTimeout(() => this.initCanvas(), 50);
      }
    },
  },

  methods: {
    initCanvas() {
      const query = this.createSelectorQuery();
      query
        .select('#signCanvas')
        .boundingClientRect((rect) => {
          if (!rect) return;
          this.setData({ canvasW: rect.width, canvasH: rect.height });
          this.clear();
        })
        .exec();
    },

    clear() {
      this.ctx = wx.createCanvasContext('signCanvas', this);
      this.ctx.setFillStyle('#ffffff');
      this.ctx.fillRect(0, 0, this.data.canvasW, this.data.canvasH);
      this.ctx.draw();
      this.setData({ hasStroke: false });
    },

    onTouchStart(e) {
      if (!this.ctx) return;
      const { x, y } = e.touches[0];
      this.setData({ drawing: true });
      this.ctx.setStrokeStyle('#000000');
      this.ctx.setLineWidth(4);
      this.ctx.setLineCap('round');
      this.ctx.setLineJoin('round');
      this.ctx.beginPath();
      this.ctx.moveTo(x, y);
    },

    onTouchMove(e) {
      if (!this.data.drawing || !this.ctx) return;
      const { x, y } = e.touches[0];
      this.ctx.lineTo(x, y);
      this.ctx.stroke();
      this.ctx.draw(true);
      this.setData({ hasStroke: true });
    },

    onTouchEnd() {
      this.setData({ drawing: false });
      if (this.ctx) this.ctx.draw(true);
    },

    doClear() {
      this.clear();
    },

    doConfirm() {
      if (!this.data.hasStroke) {
        wx.showToast({ title: '请先签名', icon: 'none' });
        return;
      }
      wx.canvasToTempFilePath({
        canvasId: 'signCanvas',
        destWidth: this.data.canvasW * 2,
        destHeight: this.data.canvasH * 2,
        success: (res) => {
          this.triggerEvent('signsubmit', { filePath: res.tempFilePath });
        },
        fail: () => {
          wx.showToast({ title: '签名导出失败', icon: 'none' });
        },
      }, this);
    },

    doClose() {
      this.triggerEvent('close');
    },
  },
});
