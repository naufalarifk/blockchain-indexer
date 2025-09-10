import { Injectable, OnModuleInit } from '@nestjs/common';
import { EthereumService } from './eth.service';
import { SolanaService } from './sol.service';
import { BitcoinService } from './btc.service';
import { MemoryStoreService } from './memory-store.service';
import { ethers } from 'ethers';

@Injectable()
export class IndexerService implements OnModuleInit {
  private blockchainStats = {
    ETH: { block: 0, txs: 0 },
    SOL: { block: 0, txs: 0 },
    BTC: { block: 0, txs: 0 },
  };

  constructor(
    readonly ethService: EthereumService,
    readonly solService: SolanaService,
    readonly btcService: BitcoinService,
    private readonly store: MemoryStoreService,
  ) {}

  private logUnifiedStats() {
    console.log('Blockchain Indexer Status:');
    console.log(JSON.stringify(this.blockchainStats, null, 2));
    console.log('');
  }

  onModuleInit() {
    // Ethereum subscription
    this.ethService.onNewBlock().subscribe({
      next: (block: ethers.Block) => {
        this.store.addBlock('eth', block);

        // Update stats
        this.blockchainStats.ETH.block = block.number;
        this.blockchainStats.ETH.txs = block.transactions.length;

        // Only fetch details for a limited number of transactions to avoid rate limits
        const maxTxToFetch = 3; // Limit to 3 transactions per block
        const txsToFetch = block.transactions.slice(0, maxTxToFetch);

        let processedCount = 0;
        for (const tx of txsToFetch) {
          // Add staggered delay between requests to respect rate limits
          setTimeout(() => {
            this.ethService.provider
              .getTransaction(tx)
              .then((fullTx) => {
                if (fullTx) {
                  this.store.addTx('eth', block.hash, fullTx);
                }
              })
              .catch((err) => {
                // Suppress rate limit warnings to reduce noise
                if (
                  !err.message?.includes('exceeded') &&
                  !err.message?.includes('concurrent') &&
                  !err.message?.includes('rate') &&
                  err.code !== 1008
                ) {
                  console.error('Error fetching ETH transaction:', err.message);
                }
              });
          }, processedCount * 500); // 500ms delay between each request
          processedCount++;
        }

        // Store basic transaction hashes for all transactions
        for (const tx of block.transactions) {
          this.store.addTx('eth', block.hash, tx);
        }

        this.logUnifiedStats();
      },
      error: (err) => {
        console.error('Error in ETH block subscription:', err);
      },
    });

    // Solana subscription
    this.solService.onNewSlot().subscribe({
      next: (slotInfo: any) => {
        this.store.addBlock('sol', slotInfo);

        // Update stats
        this.blockchainStats.SOL.block = slotInfo.slot;
        this.blockchainStats.SOL.txs = slotInfo.transactions?.length || 0;

        this.logUnifiedStats();
      },
      error: (err) => {
        console.error('Error in SOL slot subscription:', err);
      },
    });

    // Bitcoin subscription
    this.btcService.onNewBlock().subscribe({
      next: (blockInfo: any) => {
        this.store.addBlock('btc', blockInfo);

        // Update stats
        this.blockchainStats.BTC.block = blockInfo.height;
        this.blockchainStats.BTC.txs = blockInfo.transactions?.length || 0;

        this.logUnifiedStats();
      },
      error: (err) => {
        console.error('Error in BTC block subscription:', err);
      },
    });
  }
}
