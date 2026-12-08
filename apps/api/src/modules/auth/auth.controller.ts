import { Body, Controller, Get, HttpCode, Ip, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import {
  ChangePasswordSchema,
  BootstrapAdminRequestSchema,
  LoginRequestSchema,
  PasswordResetRequestSchema,
  PasswordResetSchema,
  type PasswordReset,
  RegisterRequestSchema,
  type ChangePassword,
  type BootstrapAdminRequest,
  type LoginRequest,
  type RegisterRequest,
} from '@eventos/shared';
import { AuthUser, CurrentUser, Public } from '../../common/auth/decorators';
import { ZodValidationPipe } from '../../common/zod';
import { AuthService } from './auth.service';
import { PasswordResetService } from './password-reset.service';

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly passwordReset: PasswordResetService,
  ) {}

  @Public()
  @Get('bootstrap-status')
  bootstrapStatus() {
    return this.auth.bootstrapStatus();
  }

  @Public()
  @Post('bootstrap-admin')
  bootstrapAdmin(@Body(new ZodValidationPipe(BootstrapAdminRequestSchema)) body: BootstrapAdminRequest) {
    return this.auth.bootstrapAdmin(body);
  }

  @Public()
  @Post('login')
  login(@Body(new ZodValidationPipe(LoginRequestSchema)) body: LoginRequest) {
    return this.auth.login(body);
  }

  @Public()
  @Post('register')
  register(@Body(new ZodValidationPipe(RegisterRequestSchema)) body: RegisterRequest) {
    return this.auth.register(body);
  }

  @Public()
  @Post('password/forgot')
  @HttpCode(202)
  async requestReset(
    @Body(new ZodValidationPipe(PasswordResetRequestSchema)) body: { email: string },
    @Ip() ip: string,
  ) {
    await this.passwordReset.request(body.email, ip);
    return { ok: true };
  }

  @Public()
  @Post('password/reset')
  @HttpCode(200)
  async confirmReset(
    @Body(new ZodValidationPipe(PasswordResetSchema)) body: PasswordReset,
    @Ip() ip: string,
  ) {
    await this.passwordReset.confirm(body, ip);
    return { ok: true };
  }

  @ApiBearerAuth()
  @Get('me')
  me(@CurrentUser() user: AuthUser) {
    return this.auth.me(user.id);
  }

  @ApiBearerAuth()
  @Post('password')
  @HttpCode(200)
  changePassword(
    @CurrentUser() user: AuthUser,
    @Body(new ZodValidationPipe(ChangePasswordSchema)) body: ChangePassword,
  ) {
    return this.auth.changePassword(user.id, body);
  }
}
