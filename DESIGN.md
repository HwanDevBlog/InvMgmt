# InvMgmt 재고 차감·반품 정합성 설계

## 1. 목적

ERP 실무에서 발생하는 재고 차감·취소·반품의 상태 불일치를 작은 도메인으로 재현한다. Spring Boot, JPA, 테스트 코드와 React를 사용하며 재고와 원장의 정합성을 지키는 설계 판단에 집중한다.

## 2. 핵심 범위

- 상품과 현재고 관리
- 주문에 따른 재고 차감과 취소·반품 복원
- 현재고와 재고 원장의 합계 일치
- 동일 요청의 중복 차감을 막는 멱등성
- 낙관적 락과 비관적 락을 이용한 동시성 제어
- 부분 반품과 허용된 주문 상태 전이
- 정합성 대사 결과 조회

인증, 회원가입, 마이크로서비스 분리와 전체 관리자 CRUD는 범위에서 제외한다.

## 3. 기술 스택

### 백엔드

- Java 21 + Spring Boot 3.x
- JPA/Hibernate 주력
- 복잡한 집계 조회에만 MyBatis 사용
- PostgreSQL 16 + Flyway

### 프론트엔드

- React 18 + TypeScript + Vite
- TanStack Table v8 + TanStack Query
- 재고 현황, 거래 이력, 주문 상태 추적 화면

### 테스트와 실행 환경

- JUnit 5 + AssertJ
- 테스트와 로컬 실행은 Zonky Embedded PostgreSQL 16 사용
- GitHub Actions에서 백엔드와 프론트엔드 테스트 실행

Zonky는 테스트 및 로컬 실행 전용 의존성으로 격리하며 배포용 애플리케이션 코드에는 포함하지 않는다.

## 4. 도메인 모델

| 엔티티 | 역할 |
|---|---|
| `Product` | 상품 식별 정보와 사용 상태 |
| `Stock` | 상품별 현재고와 낙관적 락 버전 |
| `StockLedger` | 재고 증감 원장과 처리 후 잔량 |
| `PurchaseOrder` / `OrderLine` | 주문과 주문 상품 |
| `IdempotencyRecord` | 중복 요청 처리 결과 |

현재고는 음수가 될 수 없고, 현재고는 해당 상품 원장 증감량의 합과 일치해야 한다. 재고 수량을 일반 수정 API로 직접 덮어쓰지 않고 도메인 명령을 통해서만 변경한다.

주문 상태 전이는 다음 순서로만 허용한다.

```text
CREATED → RESERVED → CONFIRMED → CANCELED 또는 RETURNED
              ↘ EXPIRED
```

`EXPIRED`는 재고가 이미 차감된 `RESERVED` 상태에서만 전환한다. 만료 시 예약 수량을 현재고에 복원하고 `EXPIRE` 원장을 남긴다.

## 5. 검증 기준

- `.\gradlew.bat test`로 PostgreSQL 16 기반 전체 테스트가 통과한다.
- `.\gradlew.bat localRun`으로 임베디드 PostgreSQL과 애플리케이션이 함께 실행된다.
- Flyway 적용 후 Hibernate `validate`가 스키마와 매핑의 불일치를 잡는다.
- 동시성 테스트는 락을 제거하면 실패해야 한다.

## 6. 로컬 DB 데이터 보존

- 로컬 실행은 `src/test/java/com/hwandevblog/invmgmt/LocalApplication.java`와 `LocalPostgres.java`에서 관리한다.
- PostgreSQL 포트는 15432, DB와 접속 계정은 postgres, 웹 포트는 18080을 사용한다.
- 데이터는 프로젝트의 `.local/postgres-data`, 중복 실행 잠금은 `.local/database.lock`에 두고 `.local/` 전체를 Git에서 제외한다.
- Gradle localRun·demoRun의 작업 디렉터리를 프로젝트 루트로 고정한다. DB 종료 시 데이터 삭제를 끄고 fsync를 켠다.
- DemoDataLoader는 기존 상품이 있으면 생성 작업을 건너뛰며 최초 생성 전체를 하나의 트랜잭션으로 처리한다.
