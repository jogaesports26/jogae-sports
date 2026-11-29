import { Module } from '@nestjs/common';
import { ChatController } from './chat.controller';
import { ChatService } from './chat.service';
import { WeatherModule } from '../../integrations/weather/weather.module';

@Module({
  imports: [WeatherModule],
  controllers: [ChatController],
  providers: [ChatService],
})
export class ChatModule {}
