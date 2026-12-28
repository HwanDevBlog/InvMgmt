import { StrictMode } from 'react';
import { fireEvent, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderWithQueryClient } from '../../test/renderWithQueryClient';
import { StockPage } from './StockPage';

describe('StockPage', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('API에서 받은 현재고를 표와 요약에 표시한다', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => [
          {
            productId: 1,
            sku: 'SKU-001',
            productName: '기계식 키보드',
            quantity: 25,
            version: 3,
          },
          {
            productId: 2,
            sku: 'SKU-002',
            productName: '무선 마우스',
            quantity: 0,
            version: 1,
          },
        ],
      } as Response),
    );

    renderWithQueryClient(<StockPage />);

    expect(await screen.findByText('기계식 키보드')).toBeInTheDocument();
    expect(screen.getByText('무선 마우스')).toBeInTheDocument();
    expect(within(screen.getByRole('table')).getByText('재고 있음')).toBeInTheDocument();
    expect(within(screen.getByRole('table')).getByText('품절')).toBeInTheDocument();
    expect(screen.getByText('v3')).toBeInTheDocument();
    expect(fetch).toHaveBeenCalledWith(
      '/api/stocks',
      expect.objectContaining({ headers: { Accept: 'application/json' } }),
    );
  });

  it('응답을 기다리는 동안 불러오는 중임을 표시한다', () => {
    vi.stubGlobal('fetch', vi.fn(() => new Promise<Response>(() => {})));
    renderWithQueryClient(<StockPage />);

    expect(screen.getByRole('heading', { name: '재고 정보를 불러오는 중입니다' })).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });

  it('API 오류가 발생하면 다시 불러오기 안내를 표시한다', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: false,
        status: 500,
      } as Response),
    );

    renderWithQueryClient(<StockPage />);

    expect(await screen.findByRole('alert')).toHaveTextContent(
      '재고 정보를 불러오지 못했습니다',
    );
    expect(screen.getByRole('button', { name: '다시 불러오기' })).toBeInTheDocument();
  });

  it('상품 검색·상태 필터·수량 정렬을 적용한다', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async () => [
      { productId: 1, sku: 'SKU-001', productName: '기계식 키보드', quantity: 25, version: 3 },
      { productId: 2, sku: 'SKU-002', productName: '무선 마우스', quantity: 0, version: 1 },
    ] } as Response));
    renderWithQueryClient(<StrictMode><StockPage /></StrictMode>);
    expect(await screen.findByText('기계식 키보드')).toBeInTheDocument();

    fireEvent.change(screen.getByRole('textbox', { name: '상품 검색' }), { target: { value: '마우스' } });
    expect(screen.getByRole('status')).toHaveTextContent('조회 결과 1건');
    expect(screen.queryByText('기계식 키보드')).not.toBeInTheDocument();
    fireEvent.change(screen.getByRole('textbox', { name: '상품 검색' }), { target: { value: '' } });
    fireEvent.change(screen.getByRole('combobox', { name: '재고 상태' }), { target: { value: 'empty' } });
    expect(screen.queryByText('기계식 키보드')).not.toBeInTheDocument();

    fireEvent.change(screen.getByRole('combobox', { name: '재고 상태' }), { target: { value: 'all' } });
    fireEvent.click(screen.getByRole('button', { name: '현재고' }));
    expect(within(screen.getAllByRole('row')[1]).getByText('무선 마우스')).toBeInTheDocument();
  });
});
