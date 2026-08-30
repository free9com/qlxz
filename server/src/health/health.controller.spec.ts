import { HealthController } from './health.controller';

describe('HealthController', () => {
  it('返回健康状态', () => {
    const controller = new HealthController();
    expect(controller.check()).toEqual({ status: 'ok', timestamp: expect.any(String) });
  });
});
