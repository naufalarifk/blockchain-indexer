import { Injectable, Logger } from '@nestjs/common';

@Injectable()
export class MemoryStoreService {
  private store: Record<string, { blocks: any[]; txs: Map<string, any> }> = {};
  private readonly logger = new Logger(MemoryStoreService.name);

  constructor() {
    this.store['eth'] = { blocks: [], txs: new Map() };
    this.store['btc'] = { blocks: [], txs: new Map() };
    this.store['sol'] = { blocks: [], txs: new Map() };
    console.log(this.store['eth']);
  }

  addBlock(chain: 'eth' | 'sol' | 'btc', block: any) {
    this.store[chain].blocks.push(block);
    // keep size bounded for memory safety (simple strategy)
    if (this.store[chain].blocks.length > 500) {
      this.store[chain].blocks.shift();
    }
  }

  addTx(chain: 'eth' | 'sol' | 'btc', hash: string, tx: any) {
    this.store[chain].txs.set(hash, tx);
  }

  getBlocks(chain: 'eth' | 'sol' | 'btc') {
    return this.store[chain].blocks;
  }

  getTx(chain: 'eth' | 'sol' | 'btc', hash: string) {
    return this.store[chain].txs.get(hash);
  }
}
