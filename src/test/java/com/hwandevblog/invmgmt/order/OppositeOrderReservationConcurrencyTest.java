package com.hwandevblog.invmgmt.order;

import com.hwandevblog.invmgmt.PostgresIntegrationTest;
import com.hwandevblog.invmgmt.product.CreateProductRequest;
import com.hwandevblog.invmgmt.product.ProductService;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.orm.ObjectOptimisticLockingFailureException;

import java.util.List;
import java.util.concurrent.Callable;
import java.util.concurrent.CyclicBarrier;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * 같은 상품들을 서로 반대 순서로 담은 두 주문을 동시에 예약한다.
 * 재고 갱신 순서가 주문마다 다르면 PostgreSQL 교착 상태로 실패하므로 여러 번 반복해 확인한다.
 */
@SpringBootTest
class OppositeOrderReservationConcurrencyTest extends PostgresIntegrationTest {

    private static final int ROUNDS = 15;

    @Autowired
    private ProductService productService;

    @Autowired
    private PurchaseOrderService orderService;

    @Test
    void reservesOrdersWithOppositeProductOrderWithoutDeadlock() throws Exception {
        long first = productService.create(new CreateProductRequest(
                "ZZ-OPPOSITE-A", "Opposite Product A", 100)).id();
        long second = productService.create(new CreateProductRequest(
                "ZZ-OPPOSITE-B", "Opposite Product B", 100)).id();
        ExecutorService executor = Executors.newFixedThreadPool(2);
        int reserved = 0;

        try {
            for (int round = 0; round < ROUNDS; round++) {
                long forward = createOrder("ZZ-OPPOSITE-F-" + round, first, second);
                long backward = createOrder("ZZ-OPPOSITE-B-" + round, second, first);
                CyclicBarrier start = new CyclicBarrier(2);
                var forwardResult = executor.submit(reserve(start, forward));
                var backwardResult = executor.submit(reserve(start, backward));

                // 버전 충돌은 정상적인 거절이며, 그 밖의 예외는 그대로 테스트 실패가 된다.
                int succeeded = (forwardResult.get(20, TimeUnit.SECONDS) ? 1 : 0)
                        + (backwardResult.get(20, TimeUnit.SECONDS) ? 1 : 0);
                assertThat(succeeded).isPositive();
                reserved += succeeded;
            }
        } finally {
            executor.shutdownNow();
        }

        assertThat(productService.get(first).stockQuantity()).isEqualTo(100 - reserved);
        assertThat(productService.get(second).stockQuantity()).isEqualTo(100 - reserved);
    }

    private long createOrder(String orderNumber, long firstProductId, long secondProductId) {
        return orderService.create(new CreateOrderRequest(orderNumber, List.of(
                new CreateOrderRequest.Line(firstProductId, 1),
                new CreateOrderRequest.Line(secondProductId, 1)))).id();
    }

    private Callable<Boolean> reserve(CyclicBarrier start, long orderId) {
        return () -> {
            start.await(10, TimeUnit.SECONDS);
            try {
                orderService.reserve(orderId);
                return true;
            } catch (ObjectOptimisticLockingFailureException exception) {
                return false;
            }
        };
    }
}
