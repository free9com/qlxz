import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { APP_FILTER } from '@nestjs/core';
import { validate } from './config/env.validation';
import { AuthModule } from './auth/auth.module';
import { UsersModule } from './users/users.module';
import { DomainModule } from './domain/domain.module';
import { HealthModule } from './health/health.module';
import { TasksModule } from './tasks/tasks.module';
import { ChatModule } from './chat/chat.module';
import { ScheduleModule } from './schedule/schedule.module';
import { ArchiveModule } from './archive/archive.module';
import { AdminModule } from './admin/admin.module';
import { OrgModule } from './org/org.module';
import { AllExceptionsFilter } from './common/all-exceptions.filter';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      validate,
    }),
    TypeOrmModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        type: 'mysql',
        host: config.get<string>('DB_HOST'),
        port: config.get<number>('DB_PORT') ?? 3306,
        username: config.get<string>('DB_USER'),
        password: config.get<string>('DB_PASSWORD') ?? '',
        database: config.get<string>('DB_NAME'),
        autoLoadEntities: true,
        // 生产禁用 synchronize，改用迁移（npm run migration:run）保证可重复执行。
        synchronize: config.get<string>('NODE_ENV') !== 'production',
        migrations: ['dist/migrations/*.js'],
        migrationsTableName: 'typeorm_migrations',
      }),
    }),
    AuthModule,
    UsersModule,
    DomainModule,
    HealthModule,
    TasksModule,
    ChatModule,
    ScheduleModule,
    ArchiveModule,
    AdminModule,
    OrgModule,
  ],
  providers: [
    {
      provide: APP_FILTER,
      useClass: AllExceptionsFilter,
    },
  ],
})
export class AppModule {}
