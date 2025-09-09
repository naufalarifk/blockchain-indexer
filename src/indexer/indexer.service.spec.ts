import { Test, TestingModule } from '@nestjs/testing';
import { Logger } from '@nestjs/common';
import { IndexerService } from '../../src/indexer/indexer.service';
import { BlockchainEventListener } from '../../src/indexer/config';

// Mock the BlockchainEventListener
jest.mock('../../src/indexer/config', () => {
  const mockEventListener = {
    isHealthy: jest.fn(),
    addContract: jest.fn(),
    startListening: jest.fn(),
    stopListening: jest.fn(),
    on: jest.fn(),
  };

  return {
    BlockchainEventListener: jest
      .fn()
      .mockImplementation(() => mockEventListener),
  };
});

describe('IndexerService', () => {
  let service: IndexerService;
  let mockBlockchainListener: jest.Mocked<BlockchainEventListener>;
  let loggerSpy: jest.SpyInstance;

  beforeEach(async () => {
    // Clear all mocks before each test
    jest.clearAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      providers: [IndexerService],
    }).compile();

    service = module.get<IndexerService>(IndexerService);

    // Get the mocked blockchain listener instance
    mockBlockchainListener = (service as any).blockchainListener;

    // Spy on logger methods
    loggerSpy = jest.spyOn(Logger.prototype, 'log').mockImplementation();
    jest.spyOn(Logger.prototype, 'error').mockImplementation();
    jest.spyOn(Logger.prototype, 'warn').mockImplementation();
    jest.spyOn(Logger.prototype, 'debug').mockImplementation();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  describe('constructor', () => {
    it('should create an instance with default WebSocket URL', () => {
      expect(service).toBeDefined();
      expect(BlockchainEventListener).toHaveBeenCalledWith(
        'wss://ethereum-sepolia.publicnode.com',
      );
    });

    it('should be created successfully', () => {
      expect(service).toBeDefined();
      expect(service).toBeInstanceOf(IndexerService);
    });

    it('should setup event handlers on construction', () => {
      expect(mockBlockchainListener.on).toHaveBeenCalledWith(
        'eventDetected',
        expect.any(Function),
      );
      expect(mockBlockchainListener.on).toHaveBeenCalledWith(
        'newBlock',
        expect.any(Function),
      );
      expect(mockBlockchainListener.on).toHaveBeenCalledWith(
        'eventError',
        expect.any(Function),
      );
      expect(mockBlockchainListener.on).toHaveBeenCalledWith(
        'maxReconnectsReached',
        expect.any(Function),
      );
    });
  });

  describe('onModuleInit', () => {
    it('should initialize successfully when blockchain is healthy', async () => {
      mockBlockchainListener.isHealthy.mockResolvedValue(true);

      await service.onModuleInit();

      expect(mockBlockchainListener.isHealthy).toHaveBeenCalled();
      expect(loggerSpy).toHaveBeenCalledWith('Initializing IndexerService...');
      expect(loggerSpy).toHaveBeenCalledWith(
        'Blockchain connection is healthy',
      );
    });

    it('should log warning when blockchain is unhealthy', async () => {
      const warnSpy = jest.spyOn(Logger.prototype, 'warn');
      mockBlockchainListener.isHealthy.mockResolvedValue(false);

      await service.onModuleInit();

      expect(mockBlockchainListener.isHealthy).toHaveBeenCalled();
      expect(loggerSpy).toHaveBeenCalledWith('Initializing IndexerService...');
      expect(warnSpy).toHaveBeenCalledWith(
        'Blockchain connection is not healthy',
      );
    });

    it('should handle errors during initialization', async () => {
      const errorSpy = jest.spyOn(Logger.prototype, 'error');
      const error = new Error('Connection failed');
      mockBlockchainListener.isHealthy.mockRejectedValue(error);

      await service.onModuleInit();

      expect(errorSpy).toHaveBeenCalledWith(
        'Failed to check blockchain connection health',
        error,
      );
    });
  });

  describe('setupEventHandlers', () => {
    it('should handle eventDetected event', () => {
      const processEventSpy = jest
        .spyOn(service as any, 'processBlockchainEvent')
        .mockImplementation(() => Promise.resolve());

      // Get the event handler that was registered
      const eventDetectedHandler = mockBlockchainListener.on.mock.calls.find(
        (call) => call[0] === 'eventDetected',
      )[1];

      const mockEvent = {
        eventName: 'Transfer',
        blockNumber: 12345,
        transactionHash: '0xabc123',
      };

      eventDetectedHandler(mockEvent);

      expect(loggerSpy).toHaveBeenCalledWith(
        'Event detected: Transfer at block 12345',
      );
      expect(processEventSpy).toHaveBeenCalledWith(mockEvent);
    });

    it('should handle newBlock event', () => {
      const debugSpy = jest.spyOn(Logger.prototype, 'debug');

      // Get the event handler that was registered
      const newBlockHandler = mockBlockchainListener.on.mock.calls.find(
        (call) => call[0] === 'newBlock',
      )[1];

      newBlockHandler(12345);

      expect(debugSpy).toHaveBeenCalledWith('New block detected: 12345');
    });

    it('should handle eventError event', () => {
      const errorSpy = jest.spyOn(Logger.prototype, 'error');

      // Get the event handler that was registered
      const eventErrorHandler = mockBlockchainListener.on.mock.calls.find(
        (call) => call[0] === 'eventError',
      )[1];

      const errorEvent = {
        contractAddress: '0x123',
        eventName: 'Transfer',
        error: new Error('Test error'),
      };

      eventErrorHandler(errorEvent);

      expect(errorSpy).toHaveBeenCalledWith(
        'Event error on 0x123:Transfer',
        errorEvent.error,
      );
    });

    it('should handle maxReconnectsReached event', () => {
      const errorSpy = jest.spyOn(Logger.prototype, 'error');

      // Get the event handler that was registered
      const maxReconnectsHandler = mockBlockchainListener.on.mock.calls.find(
        (call) => call[0] === 'maxReconnectsReached',
      )[1];

      maxReconnectsHandler();

      expect(errorSpy).toHaveBeenCalledWith(
        'Max reconnection attempts reached, manual intervention needed',
      );
    });
  });

  describe('processBlockchainEvent', () => {
    it('should process blockchain event successfully', async () => {
      const mockEvent = {
        transactionHash: '0xabc123',
        eventName: 'Transfer',
        blockNumber: 12345,
      };

      await (service as any).processBlockchainEvent(mockEvent);

      expect(loggerSpy).toHaveBeenCalledWith(
        'Processing transaction: 0xabc123',
      );
    });

    it('should handle errors during event processing', async () => {
      const errorSpy = jest.spyOn(Logger.prototype, 'error');
      const mockEvent = null; // This will cause an error when accessing .transactionHash

      await (service as any).processBlockchainEvent(mockEvent);

      expect(errorSpy).toHaveBeenCalledWith(
        'Error processing blockchain event',
        expect.any(Error),
      );
    });
  });

  describe('startListeningToContract', () => {
    const mockContractAddress = '0x1234567890abcdef';
    const mockAbi = [{ type: 'event', name: 'Transfer' }];
    const mockEventName = 'Transfer';

    it('should start listening to contract successfully', async () => {
      mockBlockchainListener.addContract.mockReturnValue('contract-key');
      mockBlockchainListener.startListening.mockResolvedValue(undefined);

      await service.startListeningToContract(
        mockContractAddress,
        mockAbi,
        mockEventName,
      );

      expect(mockBlockchainListener.addContract).toHaveBeenCalledWith({
        contractAddress: mockContractAddress,
        abi: mockAbi,
        eventName: mockEventName,
      });
      expect(mockBlockchainListener.startListening).toHaveBeenCalled();
      expect(loggerSpy).toHaveBeenCalledWith(
        `Started listening to ${mockEventName} events on contract ${mockContractAddress}`,
      );
    });

    it('should handle errors when starting to listen to contract', async () => {
      const errorSpy = jest.spyOn(Logger.prototype, 'error');
      const error = new Error('Failed to add contract');
      mockBlockchainListener.addContract.mockImplementation(() => {
        throw error;
      });

      await expect(
        service.startListeningToContract(
          mockContractAddress,
          mockAbi,
          mockEventName,
        ),
      ).rejects.toThrow(error);

      expect(errorSpy).toHaveBeenCalledWith(
        `Failed to start listening to contract ${mockContractAddress}`,
        error,
      );
    });
  });

  describe('stop', () => {
    it('should stop the service successfully', async () => {
      mockBlockchainListener.stopListening.mockImplementation(() => {});

      await service.stop();

      expect(mockBlockchainListener.stopListening).toHaveBeenCalled();
      expect(loggerSpy).toHaveBeenCalledWith('IndexerService stopped');
    });

    it('should handle errors when stopping the service', async () => {
      const errorSpy = jest.spyOn(Logger.prototype, 'error');
      const error = new Error('Failed to stop');
      mockBlockchainListener.stopListening.mockImplementation(() => {
        throw error;
      });

      await service.stop();

      expect(errorSpy).toHaveBeenCalledWith(
        'Error stopping IndexerService',
        error,
      );
    });
  });

  describe('getHealthStatus', () => {
    it('should return true when blockchain is healthy', async () => {
      mockBlockchainListener.isHealthy.mockResolvedValue(true);

      const result = await service.getHealthStatus();

      expect(result).toBe(true);
      expect(mockBlockchainListener.isHealthy).toHaveBeenCalled();
    });

    it('should return false when blockchain is unhealthy', async () => {
      mockBlockchainListener.isHealthy.mockResolvedValue(false);

      const result = await service.getHealthStatus();

      expect(result).toBe(false);
      expect(mockBlockchainListener.isHealthy).toHaveBeenCalled();
    });

    it('should return false and log error when health check fails', async () => {
      const errorSpy = jest.spyOn(Logger.prototype, 'error');
      const error = new Error('Health check failed');
      mockBlockchainListener.isHealthy.mockRejectedValue(error);

      const result = await service.getHealthStatus();

      expect(result).toBe(false);
      expect(errorSpy).toHaveBeenCalledWith(
        'Error checking health status',
        error,
      );
    });
  });

  describe('Integration Tests', () => {
    it('should handle complete workflow from initialization to stopping', async () => {
      // Setup mocks for successful workflow
      mockBlockchainListener.isHealthy.mockResolvedValue(true);
      mockBlockchainListener.addContract.mockReturnValue('contract-key');
      mockBlockchainListener.startListening.mockResolvedValue(undefined);
      mockBlockchainListener.stopListening.mockImplementation(() => {});

      // Initialize
      await service.onModuleInit();

      // Start listening to a contract
      await service.startListeningToContract(
        '0x123',
        [{ type: 'event', name: 'Transfer' }],
        'Transfer',
      );

      // Check health
      const healthStatus = await service.getHealthStatus();
      expect(healthStatus).toBe(true);

      // Stop service
      await service.stop();

      // Verify all methods were called
      expect(mockBlockchainListener.isHealthy).toHaveBeenCalledTimes(2); // onModuleInit + getHealthStatus
      expect(mockBlockchainListener.addContract).toHaveBeenCalled();
      expect(mockBlockchainListener.startListening).toHaveBeenCalled();
      expect(mockBlockchainListener.stopListening).toHaveBeenCalled();
    });

    it('should handle event processing workflow', async () => {
      const processEventSpy = jest.spyOn(
        service as any,
        'processBlockchainEvent',
      );

      // Get the eventDetected handler
      const eventDetectedHandler = mockBlockchainListener.on.mock.calls.find(
        (call) => call[0] === 'eventDetected',
      )[1];

      const mockEvent = {
        eventName: 'Transfer',
        blockNumber: 12345,
        transactionHash: '0xabc123',
      };

      // Trigger event
      eventDetectedHandler(mockEvent);

      expect(processEventSpy).toHaveBeenCalledWith(mockEvent);
      expect(loggerSpy).toHaveBeenCalledWith(
        'Event detected: Transfer at block 12345',
      );
    });
  });
});
