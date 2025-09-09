// Mock ethers completely before importing
const mockProvider = {
  websocket: {
    addEventListener: jest.fn(),
  },
  isHealthy: jest.fn().mockResolvedValue(true),
  on: jest.fn(),
  removeAllListeners: jest.fn(),
  getBlockNumber: jest.fn().mockResolvedValue(12345),
  getLogs: jest.fn().mockResolvedValue([]),
  getBlock: jest.fn().mockResolvedValue({ timestamp: 1234567890 }),
};

const mockContract = {
  on: jest.fn(),
  removeAllListeners: jest.fn(),
  interface: {
    parseLog: jest.fn(),
  },
};

jest.mock('ethers', () => ({
  ethers: {
    WebSocketProvider: jest.fn().mockImplementation(() => mockProvider),
    Contract: jest.fn().mockImplementation(() => mockContract),
    id: jest.fn().mockReturnValue('0x1234'),
  },
}));

import { BlockchainEventListener } from '../../src/indexer/config';

describe('BlockchainEventListener', () => {
  let listener: BlockchainEventListener;

  const mockEventConfig = {
    contractAddress: '0x1234567890abcdef',
    abi: [
      {
        type: 'event',
        name: 'Transfer',
        inputs: [
          { type: 'address', name: 'from' },
          { type: 'address', name: 'to' },
          { type: 'uint256', name: 'value' },
        ],
      },
    ],
    eventName: 'Transfer',
    fromBlock: 0,
  };

  beforeEach(() => {
    jest.clearAllMocks();
    listener = new BlockchainEventListener('wss://test-url.com');
  });
  afterEach(() => {
    jest.restoreAllMocks();
  });

  describe('constructor', () => {
    it('should create WebSocketProvider with correct URL', () => {
      const { ethers } = require('ethers');
      expect(ethers.WebSocketProvider).toHaveBeenCalledWith(
        'wss://test-url.com',
      );
    });

    it('should setup provider error handling', () => {
      expect(mockProvider.websocket.addEventListener).toHaveBeenCalledWith(
        'error',
        expect.any(Function),
      );
      expect(mockProvider.websocket.addEventListener).toHaveBeenCalledWith(
        'close',
        expect.any(Function),
      );
    });
  });

  describe('addContract', () => {
    it('should add contract and return key', () => {
      const key = listener.addContract(mockEventConfig);

      expect(key).toBe('0x1234567890abcdef-Transfer');

      const { ethers } = require('ethers');
      expect(ethers.Contract).toHaveBeenCalledWith(
        mockEventConfig.contractAddress,
        mockEventConfig.abi,
        expect.any(Object), // provider
      );
    });
  });
  describe('startListening', () => {
    beforeEach(() => {
      listener.addContract(mockEventConfig);
    });

    it('should start listening and setup event handlers', async () => {
      await listener.startListening();

      expect(mockProvider.on).toHaveBeenCalledWith(
        'block',
        expect.any(Function),
      );
      expect(mockContract.on).toHaveBeenCalledWith(
        'Transfer',
        expect.any(Function),
      );
    });

    it('should not start if already listening', async () => {
      await listener.startListening();
      jest.clearAllMocks();

      await listener.startListening();

      expect(mockProvider.on).not.toHaveBeenCalled();
    });
  });

  describe('stopListening', () => {
    beforeEach(async () => {
      listener.addContract(mockEventConfig);
      await listener.startListening();
    });

    it('should stop all listeners', () => {
      listener.stopListening();

      expect(mockProvider.removeAllListeners).toHaveBeenCalled();
      expect(mockContract.removeAllListeners).toHaveBeenCalled();
    });
  });

  describe('getHistoricalEvents', () => {
    it('should fetch and parse historical events', async () => {
      const mockLogs = [
        {
          blockNumber: 12345,
          transactionHash: '0xabc123',
          index: 0,
          topics: ['0x1234'],
          data: '0x5678',
        },
      ];

      const mockParsedLog = {
        name: 'Transfer',
        args: ['0xfrom', '0xto', '1000'],
      };

      mockProvider.getLogs.mockResolvedValue(mockLogs);
      mockProvider.getBlock.mockResolvedValue({ timestamp: 1234567890 });
      mockContract.interface.parseLog.mockReturnValue(mockParsedLog);

      const events = await listener.getHistoricalEvents(mockEventConfig);

      expect(events).toHaveLength(1);
      expect(events[0]).toMatchObject({
        blockNumber: 12345,
        transactionHash: '0xabc123',
        logIndex: 0,
        contractAddress: mockEventConfig.contractAddress.toLowerCase(),
        eventName: 'Transfer',
        args: ['0xfrom', '0xto', '1000'],
        timestamp: 1234567890,
      });
    });

    it('should handle errors during historical event fetching', async () => {
      mockProvider.getLogs.mockRejectedValue(new Error('Network error'));

      await expect(
        listener.getHistoricalEvents(mockEventConfig),
      ).rejects.toThrow('Network error');
    });

    it('should handle log parsing errors gracefully', async () => {
      const mockLogs = [
        {
          blockNumber: 12345,
          transactionHash: '0xabc123',
          index: 0,
          topics: ['0x1234'],
          data: '0x5678',
        },
      ];

      mockProvider.getLogs.mockResolvedValue(mockLogs);
      mockContract.interface.parseLog.mockImplementation(() => {
        throw new Error('Parse error');
      });

      const events = await listener.getHistoricalEvents(mockEventConfig);

      expect(events).toHaveLength(0);
    });
  });

  describe('getHistoricalEventsBatched', () => {
    it('should fetch events in batches', async () => {
      mockProvider.getBlockNumber.mockResolvedValue(20000);

      const getHistoricalEventsForRangeSpy = jest
        .spyOn(listener as any, 'getHistoricalEventsForRange')
        .mockResolvedValue([]);

      await listener.getHistoricalEventsBatched(
        { ...mockEventConfig, fromBlock: 0 },
        10000,
      );

      expect(getHistoricalEventsForRangeSpy).toHaveBeenCalledTimes(2);
      expect(getHistoricalEventsForRangeSpy).toHaveBeenNthCalledWith(1, {
        ...mockEventConfig,
        fromBlock: 0,
        toBlock: 9999,
      });
      expect(getHistoricalEventsForRangeSpy).toHaveBeenNthCalledWith(2, {
        ...mockEventConfig,
        fromBlock: 10000,
        toBlock: 20000,
      });
    });

    it('should handle batch errors and continue', async () => {
      mockProvider.getBlockNumber.mockResolvedValue(20000);

      const getHistoricalEventsForRangeSpy = jest
        .spyOn(listener as any, 'getHistoricalEventsForRange')
        .mockRejectedValueOnce(new Error('Batch error'))
        .mockResolvedValueOnce([]);

      const events = await listener.getHistoricalEventsBatched(
        { ...mockEventConfig, fromBlock: 0 },
        10000,
      );

      expect(getHistoricalEventsForRangeSpy).toHaveBeenCalledTimes(2);
      expect(events).toHaveLength(0);
    });
  });

  describe('listenWithFilter', () => {
    it('should setup filtered event listener', async () => {
      const mockFilter = { address: '0x123' };
      const mockAbi = [{ type: 'event', name: 'Transfer' }];

      await listener.listenWithFilter(mockFilter, mockAbi);

      expect(mockProvider.on).toHaveBeenCalledWith(
        mockFilter,
        expect.any(Function),
      );
    });
  });

  describe('isHealthy', () => {
    it('should return true when provider is healthy', async () => {
      mockProvider.getBlockNumber.mockResolvedValue(12345);

      const result = await listener.isHealthy();

      expect(result).toBe(true);
      expect(mockProvider.getBlockNumber).toHaveBeenCalled();
    });

    it('should return false when provider check fails', async () => {
      mockProvider.getBlockNumber.mockRejectedValue(new Error('Network error'));

      const result = await listener.isHealthy();

      expect(result).toBe(false);
    });
  });

  describe('handleEvent (private method)', () => {
    let eventEmitSpy: jest.SpyInstance;

    beforeEach(() => {
      eventEmitSpy = jest.spyOn(listener, 'emit');
      mockProvider.getBlock.mockResolvedValue({ timestamp: 1234567890 });
    });

    it('should process and emit event', async () => {
      const mockArgs = [
        '0xfrom',
        '0xto',
        '1000',
        {
          blockNumber: 12345,
          transactionHash: '0xabc123',
          index: 0,
        },
      ];

      // Call the private method through startListening flow
      await listener.startListening();
      listener.addContract(mockEventConfig);

      // Get the event handler and call it
      const eventHandler = mockContract.on.mock.calls.find(
        (call) => call[0] === 'Transfer',
      )[1];

      await eventHandler(...mockArgs);

      expect(eventEmitSpy).toHaveBeenCalledWith('eventDetected', {
        blockNumber: 12345,
        transactionHash: '0xabc123',
        logIndex: 0,
        contractAddress: '0x1234567890abcdef',
        eventName: 'Transfer',
        args: ['0xfrom', '0xto', '1000'],
        timestamp: 1234567890,
      });
    });

    it('should emit error on event processing failure', async () => {
      const mockArgs = [null]; // Invalid args to trigger error

      await listener.startListening();
      listener.addContract(mockEventConfig);

      const eventHandler = mockContract.on.mock.calls.find(
        (call) => call[0] === 'Transfer',
      )[1];

      await eventHandler(...mockArgs);

      expect(eventEmitSpy).toHaveBeenCalledWith(
        'eventError',
        expect.objectContaining({
          contractAddress: '0x1234567890abcdef',
          eventName: 'Transfer',
          error: expect.any(Error),
        }),
      );
    });
  });

  describe('reconnection handling', () => {
    it('should handle WebSocket error and attempt reconnection', async () => {
      // Get the error handler that was set up
      const errorHandler =
        mockProvider.websocket.addEventListener.mock.calls.find(
          (call) => call[0] === 'error',
        )[1];

      const handleDisconnectionSpy = jest
        .spyOn(listener as any, 'handleDisconnection')
        .mockImplementation();

      await errorHandler(new Error('WebSocket error'));

      expect(handleDisconnectionSpy).toHaveBeenCalled();
    });

    it('should handle WebSocket close and attempt reconnection', async () => {
      const closeHandler =
        mockProvider.websocket.addEventListener.mock.calls.find(
          (call) => call[0] === 'close',
        )[1];

      const handleDisconnectionSpy = jest
        .spyOn(listener as any, 'handleDisconnection')
        .mockImplementation();

      await closeHandler();

      expect(handleDisconnectionSpy).toHaveBeenCalled();
    });
  });

  describe('utility methods', () => {
    describe('getEventSignature (private)', () => {
      it('should extract event signature from ABI', () => {
        const result = (listener as any).getEventSignature(
          mockEventConfig.abi,
          'Transfer',
        );

        expect(result).toBe('address,address,uint256');
      });

      it('should throw error for non-existent event', () => {
        expect(() =>
          (listener as any).getEventSignature(
            mockEventConfig.abi,
            'NonExistent',
          ),
        ).toThrow('Event NonExistent not found in ABI');
      });
    });

    describe('getBlockTimestamp (private)', () => {
      it('should return block timestamp', async () => {
        mockProvider.getBlock.mockResolvedValue({ timestamp: 1234567890 });

        const result = await (listener as any).getBlockTimestamp(12345);

        expect(result).toBe(1234567890);
        expect(mockProvider.getBlock).toHaveBeenCalledWith(12345);
      });

      it('should return 0 when block is not found', async () => {
        mockProvider.getBlock.mockResolvedValue(null);

        const result = await (listener as any).getBlockTimestamp(12345);

        expect(result).toBe(0);
      });

      it('should return 0 on error', async () => {
        mockProvider.getBlock.mockRejectedValue(new Error('Block not found'));

        const result = await (listener as any).getBlockTimestamp(12345);

        expect(result).toBe(0);
      });
    });
  });
});
