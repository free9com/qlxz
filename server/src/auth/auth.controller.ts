import { Body, Controller, Get, Post, Query } from '@nestjs/common';
import { Type } from 'class-transformer';
import {
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
  Min,
} from 'class-validator';
import { AuthService } from './auth.service';

export class LoginDto {
  @IsString()
  @IsNotEmpty()
  code!: string;
}

export class PasswordLoginDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  username!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(128)
  password!: string;
}

/** 调试登录：userId / openid / phone 至少传一个。 */
export class DevLoginDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  userId?: number;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  openid?: string;

  @IsOptional()
  @IsString()
  @MaxLength(32)
  phone?: string;
}

@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Post('login')
  login(@Body() dto: LoginDto) {
    return this.authService.login(dto.code);
  }

  /** PC 后台账号密码登录。 */
  @Post('password-login')
  passwordLogin(@Body() dto: PasswordLoginDto) {
    return this.authService.passwordLogin(dto.username, dto.password);
  }

  /**
   * 调试用：模拟他人登录（绕过微信 code2session），仅非生产环境可用。
   * POST /auth/dev-login  { "userId": 12 } | { "phone": "138..." } | { "openid": "o..." }
   */
  @Post('dev-login')
  devLogin(@Body() dto: DevLoginDto) {
    return this.authService.devLogin(dto);
  }

  /** 调试用：搜索可模拟登录的用户，keyword 匹配姓名/手机号/openid/用户ID。 */
  @Get('dev/users')
  devListUsers(@Query('keyword') keyword?: string) {
    return this.authService.devListUsers(keyword ?? '');
  }
}
