import { Injectable, OnModuleInit } from '@nestjs/common';
import { Connection, PublicKey } from '@solana/web3.js';
import { Observable } from 'rxjs';

@Injectable()
export class SolanaService implements OnModuleInit {
  connection: Connection;

  constructor() {
    this.connection = new Connection(
      process.env.SOL_RPC_URL || 'https://api.mainnet-beta.solana.com',
      {
        commitment: 'confirmed',
        wsEndpoint: undefined, // Disable WebSocket subscriptions
      },
    );
  }

  onModuleInit() {
    console.log('Solana service initialized');

    // Test connection on startup
    this.isHealthy()
      .then((healthy) => {
        if (healthy) {
          console.log('Solana connection is healthy');
          return this.getCurrentSlot();
        } else {
          console.error('Solana connection is not healthy');
          return null;
        }
      })
      .then((slot) => {
        if (slot) {
          console.log(`Current Solana slot: ${slot}`);
        }
      })
      .catch((err) => {
        console.error('Error testing Solana connection:', err);
      });
  }

  /**
   * Returns an Observable that emits every new block (slot)
   * Using polling approach since some RPC providers don't support slot subscriptions
   */
  onNewSlot(): Observable<any> {
    return new Observable((subscriber) => {
      let lastSlot = 0;
      let isPolling = false;

      const pollForNewSlots = async () => {
        if (isPolling) return;
        isPolling = true;

        try {
          const currentSlot = await this.connection.getSlot();

          if (currentSlot > lastSlot) {
            const slotsToProcess = Math.min(currentSlot - lastSlot, 2); // Process max 2 slots at once to reduce API calls

            for (
              let slot = lastSlot + 1;
              slot <= lastSlot + slotsToProcess;
              slot++
            ) {
              // Add delay between slot processing to avoid rate limits
              await new Promise((resolve) => setTimeout(resolve, 100));

              // Fetch block data with transactions
              try {
                const blockData = await this.getBlock(slot);
                if (
                  blockData &&
                  blockData.transactions &&
                  blockData.transactions.length > 0
                ) {
                  subscriber.next({
                    slot: slot,
                    timestamp: Date.now(),
                    method: 'polling',
                    transactions: blockData.transactions || [],
                    blockTime: blockData.blockTime,
                    blockhash: blockData.blockhash,
                  });
                } else {
                  // If no block data or no transactions, emit just slot info
                  subscriber.next({
                    slot: slot,
                    timestamp: Date.now(),
                    method: 'polling',
                    transactions: [],
                  });
                }
              } catch (error) {
                // Log error if it's not just an empty slot
                console.error(`Error fetching block at slot ${slot}:`, error);
                // If error fetching block, emit just slot info
                subscriber.next({
                  slot: slot,
                  timestamp: Date.now(),
                  method: 'polling',
                  transactions: [],
                });
              }
            }

            lastSlot = lastSlot + slotsToProcess;
            console.log(
              `SOL processed slots up to ${lastSlot} (current: ${currentSlot})`,
            );
          }
        } catch (error) {
          console.error('Error polling for slots:', error);
        } finally {
          isPolling = false;
        }
      };

      // Initialize with current slot
      this.getCurrentSlot()
        .then((slot) => {
          lastSlot = slot;
          console.log(`Starting Solana polling from slot ${slot}`);
        })
        .catch((err) => {
          console.error('Error getting initial slot:', err);
        });

      // Poll every 2 seconds
      const pollInterval = setInterval(() => {
        pollForNewSlots().catch((err) => {
          console.error('Polling error:', err);
        });
      }, 2000);

      // Cleanup on unsubscribe - only polling, no subscriptions
      return () => {
        clearInterval(pollInterval);
      };
    });
  } /**
   * Returns an Observable that emits account changes for a specific account
   */
  onAccountChange(accountPubkey: string): Observable<any> {
    return new Observable((subscriber) => {
      const publicKey = new PublicKey(accountPubkey);

      const handler = (accountInfo: any, context: any) => {
        subscriber.next({
          accountInfo,
          context,
          slot: context.slot,
          publicKey: accountPubkey,
        });
      };

      // Subscribe to account changes
      const subscriptionId = this.connection.onAccountChange(
        publicKey,
        handler,
        'confirmed',
      );

      // Cleanup on unsubscribe
      return () => {
        this.connection
          .removeAccountChangeListener(subscriptionId)
          .catch((err) => {
            console.error('Error removing account change listener', err);
          });
      };
    });
  }

  /**
   * Returns an Observable that emits program account changes
   */
  onProgramAccountChange(programId: string): Observable<any> {
    return new Observable((subscriber) => {
      const programPublicKey = new PublicKey(programId);

      const handler = (keyedAccountInfo: any, context: any) => {
        subscriber.next({
          account: keyedAccountInfo.accountInfo,
          pubkey: keyedAccountInfo.accountId.toString(),
          context,
          slot: context.slot,
          programId,
        });
      };

      // Subscribe to program account changes
      const subscriptionId = this.connection.onProgramAccountChange(
        programPublicKey,
        handler,
        'confirmed',
      );

      // Cleanup on unsubscribe
      return () => {
        this.connection
          .removeProgramAccountChangeListener(subscriptionId)
          .catch((err) => {
            console.error(
              'Error removing program account change listener',
              err,
            );
          });
      };
    });
  }

  /**
   * Returns an Observable that emits signature status changes
   */
  onSignatureStatus(signature: string): Observable<any> {
    return new Observable((subscriber) => {
      const handler = (signatureResult: any, context: any) => {
        subscriber.next({
          signature,
          result: signatureResult,
          context,
          slot: context.slot,
        });
      };

      // Subscribe to signature status changes
      const subscriptionId = this.connection.onSignature(
        signature,
        handler,
        'confirmed',
      );

      // Cleanup on unsubscribe
      return () => {
        this.connection.removeSignatureListener(subscriptionId).catch((err) => {
          console.error('Error removing signature listener', err);
        });
      };
    });
  }

  /**
   * Get block by slot number
   */
  async getBlock(slot: number): Promise<any> {
    try {
      const block = await this.connection.getBlock(slot, {
        maxSupportedTransactionVersion: 0,
        commitment: 'confirmed',
      });
      return block;
    } catch (error) {
      // Many slots are empty in Solana, so don't log errors for null blocks
      if (
        error.message?.includes('not found') ||
        error.message?.includes('null')
      ) {
        return null;
      }
      console.error(`Error fetching block at slot ${slot}:`, error);
      return null;
    }
  }

  /**
   * Get account info
   */
  async getAccountInfo(publicKey: string): Promise<any> {
    try {
      const pubKey = new PublicKey(publicKey);
      const accountInfo = await this.connection.getAccountInfo(pubKey);
      return accountInfo;
    } catch (error) {
      console.error(`Error fetching account info for ${publicKey}:`, error);
      throw error;
    }
  }

  /**
   * Get transaction details
   */
  async getTransaction(signature: string): Promise<any> {
    try {
      const transaction = await this.connection.getTransaction(signature, {
        maxSupportedTransactionVersion: 0,
      });
      return transaction;
    } catch (error) {
      console.error(`Error fetching transaction ${signature}:`, error);
      throw error;
    }
  }

  /**
   * Get current slot
   */
  async getCurrentSlot(): Promise<number> {
    try {
      const slot = await this.connection.getSlot();
      return slot;
    } catch (error) {
      console.error('Error fetching current slot:', error);
      throw error;
    }
  }

  /**
   * Check connection health
   */
  async isHealthy(): Promise<boolean> {
    try {
      await this.connection.getSlot();
      return true;
    } catch (error) {
      console.error('Solana connection health check failed:', error);
      return false;
    }
  }
}
