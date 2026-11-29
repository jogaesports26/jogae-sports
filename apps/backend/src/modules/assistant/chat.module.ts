import { Module } from '@nestjs/common';
import { ChatController } from './chat.controller';
import { ChatService } from './chat.service';
import { StoreContextService } from './context/store-context.service';
import { AssistantToolsService } from './tools/assistant-tools.service';
import { WeatherModule } from '../../integrations/weather/weather.module';
import { BookingModule } from '../booking/booking.module';

@Module({
  imports: [BookingModule, WeatherModule],
  controllers: [ChatController],
  providers: [ChatService, StoreContextService, AssistantToolsService],
})
export class ChatModule {}
