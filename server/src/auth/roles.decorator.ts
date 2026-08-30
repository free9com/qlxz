import { SetMetadata } from '@nestjs/common';

export const ROLES_KEY = 'roles';

/**
 * 声明访问所需角色。用户具备任一角色即可（一人可多角色）。
 * 例：@Roles('维修班长', '项目管理员')
 */
export const Roles = (...roles: string[]) => SetMetadata(ROLES_KEY, roles);
