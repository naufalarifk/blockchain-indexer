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

  // Track scanning activity and detections
  private scanningActivity = {
    startTime: Date.now(),
    totalScannedBlocks: 0,
    tokenDetections: {
      ETH: [] as any[],
      SOL: [] as any[],
      BTC: [] as any[],
    },
    lastSummaryTime: 0, // Start at 0 to force initial summary
  };

  // 🛡️ MEMORY SAFETY: Track active timeouts to prevent leaks
  private activeTimeouts = new Set<NodeJS.Timeout>();

  constructor(
    readonly ethService: EthereumService,
    readonly solService: SolanaService,
    readonly btcService: BitcoinService,
    private readonly store: MemoryStoreService,
  ) {}

  private logUnifiedSummary() {
    const now = Date.now();
    const uptime = Math.round((now - this.scanningActivity.startTime) / 1000);
    const timeSinceLastSummary = Math.round(
      (now - this.scanningActivity.lastSummaryTime) / 1000,
    );

    // Only show summary every 15 seconds to avoid spam
    if (timeSinceLastSummary < 15) {
      return;
    }

    console.log('\n' + '='.repeat(80));
    console.log('🔍 BLOCKCHAIN INDEXER SCANNING SUMMARY');
    console.log('='.repeat(80));
    console.log(
      `⏱️  Uptime: ${uptime}s | Total Blocks Scanned: ${this.scanningActivity.totalScannedBlocks}`,
    );
    console.log('');

    // Current status
    console.log('📊 Current Status:');
    console.log(
      `   ETH: Block ${this.blockchainStats.ETH.block} (${this.blockchainStats.ETH.txs} txs)`,
    );
    console.log(
      `   SOL: Slot ${this.blockchainStats.SOL.block} (${this.blockchainStats.SOL.txs} txs)`,
    );
    console.log(
      `   BTC: Block ${this.blockchainStats.BTC.block} (${this.blockchainStats.BTC.txs} txs)`,
    );
    console.log('');

    // Token detections summary
    const ethDetections = this.scanningActivity.tokenDetections.ETH.length;
    const solDetections = this.scanningActivity.tokenDetections.SOL.length;
    const btcDetections = this.scanningActivity.tokenDetections.BTC.length;
    const totalDetections = ethDetections + solDetections + btcDetections;

    console.log('🪙 Token Detection Results:');
    console.log(`   Total Detections: ${totalDetections}`);
    console.log(
      `   ETH Tokens: ${ethDetections} | SOL Tokens: ${solDetections} | BTC Special: ${btcDetections}`,
    );
    console.log('');

    // Recent detections
    if (totalDetections > 0) {
      console.log('📋 Recent Token Activity:');

      // Show last 3 ETH detections
      const recentEth = this.scanningActivity.tokenDetections.ETH.slice(-3);
      recentEth.forEach((detection) => {
        const tokens = detection.tokens.map((t) => t.symbol).join(', ');
        console.log(`   🟦 ETH: ${tokens} (Block ${detection.block})`);
      });

      // Show last 3 SOL detections
      const recentSol = this.scanningActivity.tokenDetections.SOL.slice(-3);
      recentSol.forEach((detection) => {
        const tokens = detection.tokens.map((t) => t.symbol).join(', ');
        console.log(`   🟣 SOL: ${tokens} (Slot ${detection.slot})`);
      });

      // Show last 3 BTC detections
      const recentBtc = this.scanningActivity.tokenDetections.BTC.slice(-3);
      recentBtc.forEach((detection) => {
        const features = detection.features.join(', ');
        console.log(`   🟡 BTC: ${features} (Block ${detection.block})`);
      });
    } else {
      console.log('📋 No token activity detected in this period');
    }

    console.log('');
    console.log('='.repeat(80));
    console.log('');

    this.scanningActivity.lastSummaryTime = now;
  }

  private logUnifiedStats() {
    // Just update the scanning summary instead of individual logs
    this.logUnifiedSummary();
  }

  /**
   * 🛡️ MEMORY SAFETY: Clean up resources to prevent memory leaks
   */
  private cleanup() {
    // Clear all pending timeouts
    this.activeTimeouts.forEach((timeoutId) => {
      clearTimeout(timeoutId);
    });
    this.activeTimeouts.clear();

    // Clear token detection history to free memory
    this.scanningActivity.tokenDetections.ETH = [];
    this.scanningActivity.tokenDetections.SOL = [];
    this.scanningActivity.tokenDetections.BTC = [];

    console.log(
      '🧹 Memory cleanup completed - cleared timeouts and detection history',
    );
  }

  /**
   * 🛡️ MEMORY SAFETY: Periodic cleanup to prevent gradual memory growth
   */
  private startPeriodicCleanup() {
    setInterval(() => {
      // Clean up old timeout references that may be stale
      const timeoutCount = this.activeTimeouts.size;
      if (timeoutCount > 100) {
        console.warn(
          `⚠️  Warning: ${timeoutCount} active timeouts detected - potential memory issue`,
        );
      }

      // Force garbage collection hint (if available)
      if (global.gc) {
        global.gc();
        console.log('🗑️  Forced garbage collection');
      }
    }, 60000); // Every 60 seconds
  }

  onModuleInit() {
    // 🛡️ MEMORY SAFETY: Start periodic cleanup on initialization
    this.store.startPeriodicCleanup();
    this.startPeriodicCleanup();

    // Ethereum subscription
    this.ethService.onNewBlock().subscribe({
      next: (block: ethers.Block) => {
        this.store.addBlock('eth', block);

        // Update stats and increment total scanned blocks
        this.blockchainStats.ETH.block = block.number;
        this.blockchainStats.ETH.txs = block.transactions.length;
        this.scanningActivity.totalScannedBlocks++;

        // Only fetch details for a limited number of transactions to avoid rate limits
        const maxTxToFetch = 3; // Limit to 3 transactions per block
        const txsToFetch = block.transactions.slice(0, maxTxToFetch);

        let processedCount = 0;
        for (const tx of txsToFetch) {
          // 🛡️ MEMORY SAFETY: Track timeout to prevent memory leaks
          const timeoutId = setTimeout(() => {
            this.activeTimeouts.delete(timeoutId);

            this.ethService.provider
              .getTransaction(tx)
              .then(async (fullTx) => {
                if (fullTx) {
                  this.store.addTx('eth', block.hash, fullTx);

                  // 🔍 Test token detection
                  try {
                    const tokenAnalysis =
                      await this.ethService.analyzeTransactionForTokens(
                        fullTx.hash,
                      );
                    if (
                      tokenAnalysis.type !== 'native' &&
                      tokenAnalysis.tokens.length > 0
                    ) {
                      // Store detection for summary
                      this.scanningActivity.tokenDetections.ETH.push({
                        block: block.number,
                        txHash: fullTx.hash,
                        type: tokenAnalysis.type,
                        tokens: tokenAnalysis.tokens,
                        timestamp: Date.now(),
                      });

                      // Keep only last 10 detections to prevent memory growth
                      if (
                        this.scanningActivity.tokenDetections.ETH.length > 10
                      ) {
                        this.scanningActivity.tokenDetections.ETH =
                          this.scanningActivity.tokenDetections.ETH.slice(-10);
                      }
                    }
                  } catch {
                    // Silently handle token analysis errors
                  }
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

          // Track timeout for cleanup
          this.activeTimeouts.add(timeoutId);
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

        // Update stats and increment total scanned blocks
        this.blockchainStats.SOL.block = slotInfo.slot;
        this.blockchainStats.SOL.txs = slotInfo.transactions?.length || 0;
        this.scanningActivity.totalScannedBlocks++;

        // 🔍 Test Solana token detection (async but not awaited to avoid blocking)
        if (slotInfo.transactions && slotInfo.transactions.length > 0) {
          // Analyze first transaction in the slot for SPL tokens
          const sampleTx = slotInfo.transactions[0];
          if (sampleTx?.transaction?.signatures?.[0]) {
            const signature = sampleTx.transaction.signatures[0];
            this.solService
              .analyzeTransactionForTokens(signature)
              .then((tokenAnalysis) => {
                if (
                  tokenAnalysis.type === 'spl-token' &&
                  tokenAnalysis.tokens.length > 0
                ) {
                  // Store detection for summary
                  this.scanningActivity.tokenDetections.SOL.push({
                    slot: slotInfo.slot,
                    signature: signature,
                    type: tokenAnalysis.type,
                    tokens: tokenAnalysis.tokens,
                    timestamp: Date.now(),
                  });

                  // Keep only last 10 detections to prevent memory growth
                  if (this.scanningActivity.tokenDetections.SOL.length > 10) {
                    this.scanningActivity.tokenDetections.SOL =
                      this.scanningActivity.tokenDetections.SOL.slice(-10);
                  }
                }
              })
              .catch(() => {
                // Silently handle token analysis errors
              });
          }
        }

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

        // Update stats and increment total scanned blocks
        this.blockchainStats.BTC.block = blockInfo.height;
        this.blockchainStats.BTC.txs = blockInfo.transactions?.length || 0;
        this.scanningActivity.totalScannedBlocks++;

        // 🔍 Test Bitcoin special transaction detection
        if (blockInfo.transactions && blockInfo.transactions.length > 0) {
          // Analyze first few transactions for special features
          const sampleTxs = blockInfo.transactions.slice(0, 2);
          for (const txid of sampleTxs) {
            this.btcService
              .analyzeTransactionForTokens(txid)
              .then((analysis) => {
                if (
                  analysis.type !== 'native' &&
                  analysis.features.length > 0
                ) {
                  // Store detection for summary
                  this.scanningActivity.tokenDetections.BTC.push({
                    block: blockInfo.height,
                    txid: txid,
                    type: analysis.type,
                    features: analysis.features.map((f) => f.type),
                    timestamp: Date.now(),
                  });

                  // Keep only last 10 detections to prevent memory growth
                  if (this.scanningActivity.tokenDetections.BTC.length > 10) {
                    this.scanningActivity.tokenDetections.BTC =
                      this.scanningActivity.tokenDetections.BTC.slice(-10);
                  }
                }
              })
              .catch(() => {
                // Silently handle analysis errors
              });
          }
        }

        this.logUnifiedStats();
      },
      error: (err) => {
        console.error('Error in BTC block subscription:', err);
      },
    });
  }
}
