import { Injectable, OnModuleInit } from '@nestjs/common';
import { ethers } from 'ethers';
import { Observable } from 'rxjs';

@Injectable()
export class EthereumService implements OnModuleInit {
  provider: ethers.WebSocketProvider;

  constructor() {
    this.provider = new ethers.WebSocketProvider(process.env.ETH_WS_URL);
  }

  onModuleInit() {
    console.log('Ethereum service initialized');
  }

  /**
   * Returns an Observable that emits every new block
   */
  onNewBlock(): Observable<any> {
    return new Observable((subscriber) => {
      const handler = (blockNumber: number) => {
        // Handle the async operation without making the handler async
        this.provider
          .getBlock(blockNumber, true)
          .then((block) => {
            subscriber.next(block);
          })
          .catch((err) => {
            subscriber.error(err);
          });
      };

      this.provider.on('block', handler).catch((err) => {
        console.error('Error setting up block listener', err);
        subscriber.error(err);
      });

      // Cleanup on unsubscribe
      return () => {
        this.provider.off('block', handler).catch((err) => {
          console.error('Error removing block listener', err);
        });
      };
    });
  }
}
