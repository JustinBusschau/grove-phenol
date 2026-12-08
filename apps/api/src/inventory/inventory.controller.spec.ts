import { InventoryController } from './inventory.controller';
import { InventoryService } from './inventory.service';

describe('InventoryController', () => {
  it('delegates inventory reads to the service', async () => {
    const inventoryService = {
      getInventory: jest.fn().mockResolvedValue({ consumables: [], medications: [] }),
    } as unknown as jest.Mocked<InventoryService>;
    const controller = new InventoryController(inventoryService);

    await expect(controller.getInventory()).resolves.toEqual({
      consumables: [],
      medications: [],
    });
    expect(inventoryService.getInventory).toHaveBeenCalled();
  });
});
