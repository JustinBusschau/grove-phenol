import { Injectable } from '@nestjs/common';
import { PrismaService } from '../common/prisma/prisma.module';

@Injectable()
export class InventoryService {
  constructor(private readonly prisma: PrismaService) {}

  async getInventory() {
    const [consumables, medications] = await Promise.all([
      this.prisma.consumable.findMany({
        where: { isActive: true },
        orderBy: { name: 'asc' },
      }),
      this.prisma.medication.findMany({
        where: { isActive: true },
        orderBy: { name: 'asc' },
        include: {
          variants: {
            where: { isActive: true },
            orderBy: { createdAt: 'asc' },
          },
          stockDeliveries: {
            orderBy: { receivedAt: 'desc' },
            include: {
              vials: {
                where: { administeredAt: null },
                orderBy: { expiresAt: 'asc' },
                include: {
                  variant: {
                    select: { id: true, label: true, packSize: true },
                  },
                },
              },
            },
          },
        },
      }),
    ]);

    return {
      consumables,
      medications: medications.map((medication) => {
        const vials = medication.stockDeliveries.flatMap((delivery) =>
          delivery.vials.map((vial) => ({
            id: vial.id,
            variantId: vial.variantId,
            variantLabel: vial.variant?.label ?? '',
            packSize: vial.variant?.packSize ?? '',
            lotNumber: vial.lotNumber,
            expiry: vial.expiry,
            expiresAt: vial.expiresAt,
            isAvailable: vial.isAvailable,
            deliveryId: delivery.id,
            receivedAt: delivery.receivedAt,
            supplierReference: delivery.supplierReference,
          }))
        );

        return {
          id: medication.id,
          name: medication.name,
          description: medication.description,
          concentration: medication.concentration,
          unit: medication.unit,
          variants: medication.variants,
          availableVialCount: vials.filter((vial) => vial.isAvailable).length,
          vials,
        };
      }),
    };
  }
}
