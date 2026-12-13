import type { ScanzaOrder } from '../../types/scanza';

export type KdsStationFilter = 'all' | 'qr' | 'rush';

export function filterKdsOrders(orders: ScanzaOrder[], filter: KdsStationFilter): ScanzaOrder[] {
  return orders.filter((order) => {
    if (filter === 'qr') return order.orderType === 'QR Order';
    if (filter === 'rush') return order.priority === 'rush' || order.elapsedMins >= 14;
    return true;
  });
}
