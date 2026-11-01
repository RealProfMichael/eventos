import { Body, Controller, Get, HttpCode, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import {
  ChangePasswordSchema,
  LoginRequestSchema,
  RegisterRequestSchema,
  type ChangePassword,
  type LoginRequest,
  type RegisterRequest,
} from '@eventos/shared';
import { AuthUser, CurrentUser, Public } from '../../common/auth/decorators';
import { ZodValidationPipe } from '../../common/zod';
import { AuthService } from './auth.service';

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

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
