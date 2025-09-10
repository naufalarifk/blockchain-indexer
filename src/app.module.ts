import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { IndexerService } from './indexer/indexer.service';
import { EthereumService } from './indexer/eth.service';
import { SolanaService } from './indexer/sol.service';
import { BitcoinService } from './indexer/btc.service';
import { MemoryStoreService } from './indexer/memory-store.service';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
    }),
  ],
  controllers: [AppController],
  providers: [
    AppService,
    IndexerService,
    EthereumService,
    SolanaService,
    BitcoinService,
    MemoryStoreService,
  ],
})
export class AppModule {}
