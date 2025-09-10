import { Test, TestingModule } from '@nestjs/testing';
import { SolanaService } from './sol.service';

// Mock @solana/web3.js
jest.mock('@solana/web3.js', () => {
  const mockConnection = {
    onSlotUpdate: jest.fn().mockReturnValue(1),
    removeSlotUpdateListener: jest.fn().mockResolvedValue(true),
    onAccountChange: jest.fn().mockReturnValue(2),
    removeAccountChangeListener: jest.fn().mockResolvedValue(true),
    onProgramAccountChange: jest.fn().mockReturnValue(3),
    removeProgramAccountChangeListener: jest.fn().mockResolvedValue(true),
    onSignature: jest.fn().mockReturnValue(4),
    removeSignatureListener: jest.fn().mockResolvedValue(true),
    getBlock: jest.fn().mockResolvedValue({
      blockTime: 1234567890,
      transactions: [],
    }),
    getAccountInfo: jest.fn().mockResolvedValue({
      data: Buffer.from('test'),
      executable: false,
      lamports: 1000000,
      owner: 'mockOwner',
    }),
    getTransaction: jest.fn().mockResolvedValue({
      slot: 12345,
      transaction: {},
    }),
    getSlot: jest.fn().mockResolvedValue(12345),
  };

  return {
    Connection: jest.fn().mockImplementation(() => mockConnection),
    PublicKey: jest.fn().mockImplementation((key) => ({ toString: () => key })),
  };
});

describe('SolanaService', () => {
  let service: SolanaService;
  let mockConnection: any;

  beforeEach(async () => {
    jest.clearAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      providers: [SolanaService],
    }).compile();

    service = module.get<SolanaService>(SolanaService);
    mockConnection = (service as any).connection;
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  describe('constructor', () => {
    it('should be defined', () => {
      expect(service).toBeDefined();
    });

    it('should create connection with environment URL', () => {
      const { Connection } = require('@solana/web3.js');
      expect(Connection).toHaveBeenCalledWith(
        process.env.SOL_RPC_URL || 'https://api.mainnet-beta.solana.com',
        'confirmed',
      );
    });
  });

  describe('onModuleInit', () => {
    it('should log initialization message', () => {
      const consoleSpy = jest.spyOn(console, 'log').mockImplementation();
      service.onModuleInit();
      expect(consoleSpy).toHaveBeenCalledWith('Solana service initialized');
      consoleSpy.mockRestore();
    });
  });

  describe('onNewSlot', () => {
    it('should create observable that emits slot updates', (done) => {
      const mockSlotInfo = { slot: 12345 };
      const mockBlock = { blockTime: 1234567890, transactions: [] };

      mockConnection.getBlock.mockResolvedValue(mockBlock);

      const observable = service.onNewSlot();

      observable.subscribe({
        next: (data) => {
          expect(data).toEqual({
            slot: 12345,
            block: mockBlock,
            timestamp: 1234567890,
          });
          done();
        },
      });

      // Simulate the handler being called
      const handler = mockConnection.onSlotUpdate.mock.calls[0][0];
      handler(mockSlotInfo);
    });

    it('should handle errors when fetching block', (done) => {
      const mockSlotInfo = { slot: 12345 };
      const error = new Error('Block fetch failed');

      mockConnection.getBlock.mockRejectedValue(error);

      const observable = service.onNewSlot();

      observable.subscribe({
        error: (err) => {
          expect(err).toBe(error);
          done();
        },
      });

      // Simulate the handler being called
      const handler = mockConnection.onSlotUpdate.mock.calls[0][0];
      handler(mockSlotInfo);
    });
  });

  describe('onAccountChange', () => {
    it('should create observable for account changes', (done) => {
      const accountPubkey = 'mockPublicKey';
      const mockAccountInfo = { data: Buffer.from('test') };
      const mockContext = { slot: 12345 };

      const observable = service.onAccountChange(accountPubkey);

      observable.subscribe({
        next: (data) => {
          expect(data).toEqual({
            accountInfo: mockAccountInfo,
            context: mockContext,
            slot: 12345,
            publicKey: accountPubkey,
          });
          done();
        },
      });

      // Simulate the handler being called
      const handler = mockConnection.onAccountChange.mock.calls[0][1];
      handler(mockAccountInfo, mockContext);
    });
  });

  describe('getBlock', () => {
    it('should fetch block by slot', async () => {
      const slot = 12345;
      const mockBlock = { blockTime: 1234567890 };

      mockConnection.getBlock.mockResolvedValue(mockBlock);

      const result = await service.getBlock(slot);

      expect(result).toBe(mockBlock);
      expect(mockConnection.getBlock).toHaveBeenCalledWith(slot, {
        maxSupportedTransactionVersion: 0,
      });
    });

    it('should handle errors when fetching block', async () => {
      const slot = 12345;
      const error = new Error('Block not found');

      mockConnection.getBlock.mockRejectedValue(error);

      await expect(service.getBlock(slot)).rejects.toThrow('Block not found');
    });
  });

  describe('getAccountInfo', () => {
    it('should fetch account info', async () => {
      const publicKey = 'mockPublicKey';
      const mockAccountInfo = { lamports: 1000000 };

      mockConnection.getAccountInfo.mockResolvedValue(mockAccountInfo);

      const result = await service.getAccountInfo(publicKey);

      expect(result).toBe(mockAccountInfo);
    });
  });

  describe('getCurrentSlot', () => {
    it('should fetch current slot', async () => {
      const mockSlot = 12345;

      mockConnection.getSlot.mockResolvedValue(mockSlot);

      const result = await service.getCurrentSlot();

      expect(result).toBe(mockSlot);
    });
  });

  describe('isHealthy', () => {
    it('should return true when connection is healthy', async () => {
      mockConnection.getSlot.mockResolvedValue(12345);

      const result = await service.isHealthy();

      expect(result).toBe(true);
    });

    it('should return false when connection check fails', async () => {
      const consoleSpy = jest.spyOn(console, 'error').mockImplementation();
      mockConnection.getSlot.mockRejectedValue(new Error('Connection failed'));

      const result = await service.isHealthy();

      expect(result).toBe(false);
      expect(consoleSpy).toHaveBeenCalledWith(
        'Solana connection health check failed:',
        expect.any(Error),
      );

      consoleSpy.mockRestore();
    });
  });
});
