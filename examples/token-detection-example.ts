/**
 * Token Detection Example
 *
 * This file demonstrates how to use the token detection features
 * across different blockchains in the indexer
 */

import { EthereumService } from '../src/indexer/eth.service';
import { SolanaService } from '../src/indexer/sol.service';
import { BitcoinService } from '../src/indexer/btc.service';

export class TokenDetectionExample {
  constructor(
    private ethService: EthereumService,
    private solService: SolanaService,
    private btcService: BitcoinService,
  ) {}

  /**
   * Example: Analyze Ethereum transaction for ERC-20 tokens
   */
  async analyzeEthereumTransaction() {
    // Example USDC transfer transaction
    const txHash = '0x1234...'; // Replace with actual transaction hash

    const analysis = await this.ethService.analyzeTransactionForTokens(txHash);

    console.log('Ethereum Transaction Analysis:');
    console.log('Type:', analysis.type); // 'native', 'erc20', 'multi-token'
    console.log('Tokens involved:', analysis.tokens);

    // Example output:
    // {
    //   type: 'erc20',
    //   tokens: [{
    //     address: '0xA0b86a33E6411E8c0B94E99b045d8bB6ff467C39',
    //     name: 'USD Coin',
    //     symbol: 'USDC',
    //     decimals: 6,
    //     from: '0x...',
    //     to: '0x...',
    //     amount: '1000000' // 1 USDC (6 decimals)
    //   }]
    // }
  }

  /**
   * Example: Analyze Solana transaction for SPL tokens
   */
  async analyzeSolanaTransaction() {
    // Example SPL token transfer
    const signature = '5Kg2...'; // Replace with actual signature

    const analysis =
      await this.solService.analyzeTransactionForTokens(signature);

    console.log('Solana Transaction Analysis:');
    console.log('Type:', analysis.type); // 'native', 'spl-token'
    console.log('Tokens involved:', analysis.tokens);
    console.log('Instructions:', analysis.instructions);

    // Example output:
    // {
    //   type: 'spl-token',
    //   tokens: [{
    //     account: '7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU',
    //     mint: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v',
    //     owner: '9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM',
    //     symbol: 'USDC',
    //     decimals: 6
    //   }],
    //   instructions: [{
    //     type: 'Transfer',
    //     accounts: [1, 2, 3],
    //     data: [3, 0, 0, 0, ...]
    //   }]
    // }
  }

  /**
   * Example: Analyze Bitcoin transaction for special features
   */
  async analyzeBitcoinTransaction() {
    // Example Bitcoin transaction
    const txid = 'abcd1234...'; // Replace with actual transaction ID

    const analysis = await this.btcService.analyzeTransactionForTokens(txid);

    console.log('Bitcoin Transaction Analysis:');
    console.log('Type:', analysis.type); // 'native', 'data', 'ordinal', 'multisig'
    console.log('Features:', analysis.features);

    // Example output for Ordinal inscription:
    // {
    //   type: 'ordinal',
    //   features: [{
    //     type: 'potential_ordinal',
    //     witness_size: 2048
    //   }],
    //   inputs: 1,
    //   outputs: 2,
    //   value: 0.001
    // }

    // Example output for OP_RETURN data:
    // {
    //   type: 'data',
    //   features: [{
    //     type: 'op_return',
    //     data: '6a2048656c6c6f20576f726c64', // "Hello World" in hex
    //     value: 0
    //   }]
    // }
  }

  /**
   * Real-time token monitoring example
   */
  async startTokenMonitoring() {
    // Monitor Ethereum for ERC-20 transfers
    this.ethService.onNewBlock().subscribe(async (block) => {
      console.log(`New ETH block ${block.number}`);

      // Analyze first few transactions for tokens
      const sampleTxs = block.transactions.slice(0, 3);
      for (const txHash of sampleTxs) {
        try {
          const analysis =
            await this.ethService.analyzeTransactionForTokens(txHash);
          if (analysis.type !== 'native' && analysis.tokens.length > 0) {
            console.log(`🪙 Token activity in ${txHash}:`, analysis.tokens);
          }
        } catch (err) {
          // Handle rate limits gracefully
        }
      }
    });

    // Monitor Solana for SPL token transfers
    this.solService.onNewSlot().subscribe(async (slotInfo) => {
      if (slotInfo.transactions && slotInfo.transactions.length > 0) {
        console.log(
          `New SOL slot ${slotInfo.slot} with ${slotInfo.transactions.length} txs`,
        );

        // Analyze a sample transaction
        const sampleTx = slotInfo.transactions[0];
        if (
          sampleTx &&
          sampleTx.transaction &&
          sampleTx.transaction.signatures
        ) {
          try {
            const signature = sampleTx.transaction.signatures[0];
            const analysis =
              await this.solService.analyzeTransactionForTokens(signature);
            if (analysis.type === 'spl-token') {
              console.log(
                `🟣 SPL token activity in ${signature}:`,
                analysis.tokens,
              );
            }
          } catch (err) {
            // Handle errors gracefully
          }
        }
      }
    });

    // Monitor Bitcoin for special transactions
    this.btcService.onNewBlock().subscribe(async (blockInfo) => {
      console.log(`New BTC block ${blockInfo.height}`);

      // Check a few transactions for special features
      const sampleTxs = blockInfo.transactions.slice(0, 5);
      for (const txid of sampleTxs) {
        try {
          const analysis =
            await this.btcService.analyzeTransactionForTokens(txid);
          if (analysis.type !== 'native') {
            console.log(
              `₿ Special BTC activity in ${txid}:`,
              analysis.features,
            );
          }
        } catch (err) {
          // Handle errors gracefully
        }
      }
    });
  }
}

/**
 * Common token contracts for reference
 */
export const COMMON_TOKENS = {
  ethereum: {
    USDC: '0xA0b86a33E6411E8c0B94E99b045d8bB6ff467C39',
    USDT: '0xdAC17F958D2ee523a2206206994597C13D831ec7',
    WETH: '0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2',
    UNI: '0x1f9840a85d5aF5bf1D1762F925BDADdC4201F984',
  },
  solana: {
    USDC: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v',
    USDT: 'Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB',
    SOL_WRAPPED: 'So11111111111111111111111111111111111111112',
    RAY: '4k3Dyjzvzp8eMZWUXbBCjEvwSkkk59S5iCNLY3QrkX6R',
  },
};
