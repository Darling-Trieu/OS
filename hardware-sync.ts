/**
 * KHÁI NIỆM (CONCEPT):
 * Đồng bộ hóa phần cứng (Hardware-assisted Synchronization) sử dụng các chỉ thị nguyên tử đặc biệt
 * của CPU (như Compare-and-Swap - CAS, Test-and-Set) để thực hiện kiểm tra và thay đổi trạng thái
 * của một biến khóa một cách nguyên tố (atomic).
 * Nhờ CAS, ta có thể xây dựng Spinlock (khóa xoay) - một cơ chế Mutex đơn giản nơi tiến trình lặp liên tục
 * (busy waiting) để chờ có khóa.
 *
 * LUỒNG HOẠT ĐỘNG (WORKFLOW):
 * 1. Định nghĩa lớp Spinlock với phương thức `lock()` sử dụng `Atomics.compareExchange` (CAS).
 *    Nếu giá trị khóa là 0 (chưa khóa), chuyển nó lên 1 và cho phép vào Critical Section.
 *    Ngược lại, nếu giá trị là 1, tiếp tục lặp vòng lặp `while` chờ đợi.
 * 2. Luồng chính khởi tạo vùng nhớ dùng chung gồm biến khóa `lock` (index 0) và biến đếm `counter` (index 1).
 * 3. Chạy hai kịch bản song song:
 *    - TEST 1 (No lock): Các luồng tăng `counter` đồng thời không dùng khóa gây Race Condition.
 *    - TEST 2 (Spinlock): Các luồng cạnh tranh giành khóa `Spinlock` trước khi tăng `counter` và mở khóa sau đó.
 * 4. Kiểm chứng: TEST 2 ngăn chặn thành công tranh chấp tài nguyên, trả về kết quả chính xác 100%.
 */

import { Worker, isMainThread, workerData } from 'node:worker_threads';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);

const NUM_WORKERS = 4;
const ITERATIONS_PER_WORKER = 200000;
const EXPECTED_SUM = NUM_WORKERS * ITERATIONS_PER_WORKER;

/**
 * Lớp Spinlock tự thiết kế sử dụng chỉ thị Compare-And-Swap (CAS) phần cứng
 * thông qua API Atomics.compareExchange của JavaScript.
 */
class Spinlock {
  private sharedArray: Int32Array;
  private lockIndex: number;

  constructor(sharedBuffer: SharedArrayBuffer, lockIndex: number) {
    this.sharedArray = new Int32Array(sharedBuffer);
    this.lockIndex = lockIndex;
  }

  /**
   * Acquire Lock (Vào vùng Critical Section)
   * Sử dụng Compare-and-Swap:
   * Nếu giá trị tại lockIndex bằng 0 (chưa khóa), ghi đè bằng 1 (khóa) và trả về 0.
   * Nếu giá trị là 1 (đang bị khóa), CAS trả về 1, luồng tiếp tục lặp (spin).
   */
  lock() {
    while (Atomics.compareExchange(this.sharedArray, this.lockIndex, 0, 1) !== 0) {
      // Busy waiting (xoay vòng tại chỗ chờ khóa được giải phóng)
    }
  }

  /**
   * Release Lock (Thoát khỏi Critical Section)
   * Chỉ cần đặt lại giá trị khóa về 0.
   */
  unlock() {
    Atomics.store(this.sharedArray, this.lockIndex, 0);
  }
}

interface WorkerConfig {
  sharedBuffer: SharedArrayBuffer;
  mode: 'nolock' | 'spinlock';
  iterations: number;
}

if (isMainThread) {
  main();
} else {
  runWorker();
}

async function main() {
  console.log('================================================================');
  console.log('DEMO: PHAN CUNG DONG BO - COMPARE-AND-SWAP (CAS) & SPINLOCK');
  console.log(`Cau hinh: ${NUM_WORKERS} Threads, moi Thread lap ${ITERATIONS_PER_WORKER.toLocaleString()} lan.`);
  console.log(`Ket qua ky vong (Expected): ${EXPECTED_SUM.toLocaleString()}`);
  console.log('================================================================\n');

  // Khởi tạo bộ nhớ dùng chung (8 bytes):
  // - Index 0: Biến khóa Spinlock (0: Unlocked, 1: Locked)
  // - Index 1: Biến đếm chung counter
  const sharedBuffer = new SharedArrayBuffer(8);
  const sharedArray = new Int32Array(sharedBuffer);

  // 1. Chạy không dùng khóa
  console.log('--- TEST 1: CHAY KHONG DUNG KHOA (NO LOCK) ---');
  sharedArray[0] = 0;
  sharedArray[1] = 0;
  console.log('Đang chay...');
  const resultNoLock = await runTest('nolock', sharedBuffer);
  const lossNoLock = EXPECTED_SUM - resultNoLock;
  console.log(`Ket qua thuc te:   ${resultNoLock.toLocaleString()}`);
  console.log(`Hao hut du lieu:   ${lossNoLock.toLocaleString()}`);
  console.log(lossNoLock > 0 ? '[LOI] Xay ra Race Condition nghiem trong!' : '[OK] Khong co loi.');
  console.log('\n----------------------------------------------------------------\n');

  // 2. Chạy dùng Spinlock tự chế qua CAS
  console.log('--- TEST 2: CHAY VOI SPINLOCK TU CHE (COMPARE-AND-SWAP) ---');
  sharedArray[0] = 0;
  sharedArray[1] = 0;
  console.log('Đang chay...');
  const startTime = Date.now();
  const resultSpinlock = await runTest('spinlock', sharedBuffer);
  const duration = Date.now() - startTime;
  const lossSpinlock = EXPECTED_SUM - resultSpinlock;
  console.log(`Thoi gian chay:    ${duration}ms`);
  console.log(`Ket qua thuc te:   ${resultSpinlock.toLocaleString()}`);
  console.log(`Hao hut du lieu:   ${lossSpinlock.toLocaleString()}`);
  console.log(lossSpinlock === 0 
    ? '[OK] THANH CONG: Spinlock dung CAS ngan chan thanh cong Race Condition, ket qua dat 100%!' 
    : '[LOI] Lock hoat dong sai.'
  );
  console.log('================================================================');
}

function runTest(mode: 'nolock' | 'spinlock', sharedBuffer: SharedArrayBuffer): Promise<number> {
  return new Promise((resolve) => {
    let completed = 0;
    const sharedArray = new Int32Array(sharedBuffer);

    for (let i = 0; i < NUM_WORKERS; i++) {
      const config: WorkerConfig = {
        sharedBuffer,
        mode,
        iterations: ITERATIONS_PER_WORKER,
      };

      const worker = new Worker(__filename, { workerData: config });
      worker.on('exit', () => {
        completed++;
        if (completed === NUM_WORKERS) {
          resolve(sharedArray[1]);
        }
      });
    }
  });
}

function runWorker() {
  const { sharedBuffer, mode, iterations } = workerData as WorkerConfig;
  const sharedArray = new Int32Array(sharedBuffer);
  const lock = new Spinlock(sharedBuffer, 0);

  if (mode === 'nolock') {
    for (let i = 0; i < iterations; i++) {
      sharedArray[1]++;
    }
  } else {
    for (let i = 0; i < iterations; i++) {
      lock.lock();
      // Critical Section
      sharedArray[1]++;
      lock.unlock();
    }
  }

  process.exit(0);
}
