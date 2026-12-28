import { ApiError, getJson } from '../../api/http';
import type { Order } from './types';

export type OrderAction = 'reserve' | 'confirm' | 'expire' | 'cancel';
export type ReturnOrderLine = { orderLineId: number; quantity: number };
export type OrderProduct = { id: number; sku: string; name: string; active: boolean; stockQuantity: number };
export type CreateOrderInput = {
  orderNumber: string;
  lines: { productId: number; quantity: number }[];
};

export function fetchOrders(signal?: AbortSignal): Promise<Order[]> {
  return getJson<Order[]>('/api/orders', signal);
}

export function fetchOrderProducts(signal?: AbortSignal): Promise<OrderProduct[]> {
  return getJson<OrderProduct[]>('/api/products', signal);
}

export async function createOrder(input: CreateOrderInput): Promise<Order> {
  const response = await fetch('/api/orders', {
    method: 'POST',
    headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
  if (!response.ok) {
    throw new ApiError('주문을 생성하지 못했습니다.', response.status);
  }
  return response.json() as Promise<Order>;
}

// 같은 409라도 재고 부족과 상태 충돌을 구분할 수 있도록 서버가 보낸 이유를 함께 전달한다.
async function readDetail(response: Response): Promise<string | undefined> {
  try {
    const problem = await response.json() as { detail?: unknown };
    return typeof problem.detail === 'string' ? problem.detail : undefined;
  } catch {
    return undefined;
  }
}

async function postOrder(url: string, idempotencyKey: string, body?: unknown): Promise<Order> {
  const response = await fetch(url, {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      'Idempotency-Key': idempotencyKey,
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!response.ok) {
    throw new ApiError('주문을 처리하지 못했습니다.', response.status, await readDetail(response));
  }
  return response.json() as Promise<Order>;
}

export function executeOrderAction(orderId: number, action: OrderAction, idempotencyKey: string): Promise<Order> {
  return postOrder(`/api/orders/${orderId}/${action}`, idempotencyKey);
}

export function returnOrderItems(orderId: number, lines: ReturnOrderLine[], idempotencyKey: string): Promise<Order> {
  return postOrder(`/api/orders/${orderId}/returns`, idempotencyKey, { lines });
}
