import { Test, TestingModule } from '@nestjs/testing';
import { BitcoinService } from './btc.service';

describe('BitcoinService', () => {
  let service: BitcoinService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [BitcoinService],
    }).compile();

    service = module.get<BitcoinService>(BitcoinService);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  describe('constructor', () => {
    it('should be defined', () => {
      expect(service).toBeDefined();
    });

    it('should initialize with environment variables', () => {
      expect(service).toBeInstanceOf(BitcoinService);
    });
  });

  describe('onModuleInit', () => {
    it('should log initialization message', () => {
      const consoleSpy = jest.spyOn(console, 'log').mockImplementation();
      service.onModuleInit();
      expect(consoleSpy).toHaveBeenCalledWith('Bitcoin service initialized');
      consoleSpy.mockRestore();
    });
  });

  describe('onNewBlock', () => {
    it('should create observable that emits block updates', (done) => {
      jest.spyOn(service, 'getCurrentBlockHeight').mockResolvedValue(100);
      jest.spyOn(service, 'getBlockHash').mockResolvedValue('test-hash');
      jest.spyOn(service, 'getBlock').mockResolvedValue({
        hash: 'test-hash',
        height: 101,
        time: 1234567890,
        tx: ['tx1', 'tx2'],
        size: 1000000,
        weight: 4000000,
      });

      const observable = service.onNewBlock();

      observable.subscribe({
        next: (data) => {
          expect(data).toEqual({
            height: 101,
            hash: 'test-hash',
            timestamp: 1234567890000,
            transactions: ['tx1', 'tx2'],
            size: 1000000,
            weight: 4000000,
            method: 'polling',
          });
          done();
        },
      });

      // Simulate polling by manually triggering the logic
      setTimeout(() => {
        // The observable should have initialized and started polling
      }, 100);
    });
  });

  describe('getCurrentBlockHeight', () => {
    it('should return current block height', async () => {
      const mockHeight = 2500123;
      jest.spyOn(service as any, 'makeRpcCall').mockResolvedValue(mockHeight);

      const result = await service.getCurrentBlockHeight();

      expect(result).toBe(mockHeight);
    });

    it('should handle errors', async () => {
      jest
        .spyOn(service as any, 'makeRpcCall')
        .mockRejectedValue(new Error('RPC error'));

      await expect(service.getCurrentBlockHeight()).rejects.toThrow(
        'RPC error',
      );
    });
  });

  describe('getBlockHash', () => {
    it('should return block hash for given height', async () => {
      const height = 123456;
      const mockHash = '000000000000001234567890abcdef';
      jest.spyOn(service as any, 'makeRpcCall').mockResolvedValue(mockHash);

      const result = await service.getBlockHash(height);

      expect(result).toBe(mockHash);
      expect(service['makeRpcCall']).toHaveBeenCalledWith('getblockhash', [
        height,
      ]);
    });
  });

  describe('getBlock', () => {
    it('should return block data for given hash', async () => {
      const hash = 'test-hash';
      const mockBlock = {
        hash: hash,
        height: 123456,
        time: 1234567890,
        tx: ['tx1', 'tx2', 'tx3'],
        size: 1000000,
        weight: 4000000,
      };
      jest.spyOn(service as any, 'makeRpcCall').mockResolvedValue(mockBlock);

      const result = await service.getBlock(hash);

      expect(result).toEqual(mockBlock);
      expect(service['makeRpcCall']).toHaveBeenCalledWith('getblock', [hash]);
    });
  });

  describe('getTransaction', () => {
    it('should return transaction data for given txid', async () => {
      const txid = 'test-txid';
      const mockTx = {
        txid: txid,
        size: 250,
        vsize: 150,
        weight: 600,
        locktime: 0,
        vin: [{ txid: 'prev_tx', vout: 0 }],
        vout: [{ value: 0.001, scriptPubKey: { addresses: ['address1'] } }],
      };
      jest.spyOn(service as any, 'makeRpcCall').mockResolvedValue(mockTx);

      const result = await service.getTransaction(txid);

      expect(result).toEqual(mockTx);
      expect(service['makeRpcCall']).toHaveBeenCalledWith('getrawtransaction', [
        txid,
        true,
      ]);
    });
  });

  describe('isHealthy', () => {
    it('should return true when connection is healthy', async () => {
      jest.spyOn(service, 'getCurrentBlockHeight').mockResolvedValue(123456);

      const result = await service.isHealthy();

      expect(result).toBe(true);
    });

    it('should return false when connection check fails', async () => {
      const consoleSpy = jest.spyOn(console, 'error').mockImplementation();
      jest
        .spyOn(service, 'getCurrentBlockHeight')
        .mockRejectedValue(new Error('Connection failed'));

      const result = await service.isHealthy();

      expect(result).toBe(false);
      expect(consoleSpy).toHaveBeenCalledWith(
        'Bitcoin connection health check failed:',
        expect.any(Error),
      );

      consoleSpy.mockRestore();
    });
  });

  describe('simulateBitcoinRpc', () => {
    it('should simulate getblockcount', async () => {
      const result = await (service as any).simulateBitcoinRpc(
        'getblockcount',
        [],
      );
      expect(typeof result).toBe('number');
      expect(result).toBeGreaterThan(2500000);
    });

    it('should simulate getblockhash', async () => {
      const height = 123456;
      const result = await (service as any).simulateBitcoinRpc('getblockhash', [
        height,
      ]);
      expect(result).toContain('000000000000');
      expect(result).toContain(height.toString().padStart(10, '0'));
    });

    it('should simulate getblock', async () => {
      const hash = '000000000000001234567890abcdef';
      const result = await (service as any).simulateBitcoinRpc('getblock', [
        hash,
      ]);
      expect(result).toHaveProperty('hash', hash);
      expect(result).toHaveProperty('height');
      expect(result).toHaveProperty('time');
      expect(result).toHaveProperty('tx');
      expect(result).toHaveProperty('size');
      expect(result).toHaveProperty('weight');
    });

    it('should simulate getrawtransaction', async () => {
      const txid = 'test-txid';
      const result = await (service as any).simulateBitcoinRpc(
        'getrawtransaction',
        [txid],
      );
      expect(result).toHaveProperty('txid', txid);
      expect(result).toHaveProperty('size');
      expect(result).toHaveProperty('vsize');
      expect(result).toHaveProperty('weight');
    });

    it('should throw error for unsupported method', async () => {
      await expect(
        (service as any).simulateBitcoinRpc('unsupported', []),
      ).rejects.toThrow('Unsupported RPC method: unsupported');
    });
  });
});
