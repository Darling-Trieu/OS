/**
 * KHÁI NIỆM (CONCEPT):
 * Bài toán Nhà sản xuất - Người tiêu dùng (Producer-Consumer) là bài toán đồng bộ hóa kinh điển
 * quản lý một bộ đệm giới hạn kích thước (Bounded Buffer).
 * Giải pháp sử dụng 3 Semaphore:
 * 1. `empty` (đếm số ô trống): Producer chờ nếu empty == 0 (buffer đầy).
 * 2. `full` (đếm số ô có hàng): Consumer chờ nếu full == 0 (buffer trống).
 * 3. `mutex` (loại trừ tương hỗ): Đảm bảo chỉ 1 luồng được ghi/đọc bộ đệm tại một thời điểm.
 * Lớp Semaphore tự chế dùng `Atomics.wait` để ngủ (block) khi tài nguyên = 0, tránh hao tốn 100% CPU.
 *
 * LUỒNG HOẠT ĐỘNG (WORKFLOW):
 * 1. Khởi tạo Shared Memory chứa 3 semaphore (mutex = 1, empty = 5, full = 0), con trỏ ghi `in`/đọc `out` và mảng buffer.
 * 2. Khởi chạy song song luồng Producer và luồng Consumer.
 * 3. Producer sản xuất ngẫu nhiên, thực hiện: `empty.wait() -> mutex.wait() -> [Ghi Buffer] -> mutex.signal() -> full.signal()`.
 * 4. Consumer tiêu thụ ngẫu nhiên, thực hiện: `full.wait() -> mutex.wait() -> [Đọc Buffer] -> mutex.signal() -> empty.signal()`.
 * 5. Các luồng ngủ và thức nhịp nhàng nhờ Atomics, ngăn chặn hoàn toàn Race Condition và hiện tượng ghi đè/đọc rỗng.
 */

import { Worker, isMainThread, workerData } from 'node:worker_threads';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);

const BUFFER_SIZE = 5;
const TOTAL_ITEMS = 20;

/**
 * Lớp Semaphore tự xây dựng sử dụng cơ chế chặn luồng (blocking wait)
 * bằng các hàm hệ thống Atomics.wait và Atomics.notify của Node.js.
 */
class Semaphore {
  private array: Int32Array;
  private index: number;

  constructor(sharedBuffer: SharedArrayBuffer, index: number, initialValue?: number) {
    this.array = new Int32Array(sharedBuffer);
    this.index = index;
    if (initialValue !== undefined) {
      this.array[index] = initialValue;
    }
  }

  wait() {
    while (true) {
      const current = Atomics.load(this.array, this.index);
      if (current > 0) {
        // Cố gắng giảm giá trị đi 1 bằng phép CAS nguyên tố
        if (Atomics.compareExchange(this.array, this.index, current, current - 1) === current) {
          return; // Thành công giảm giá trị (chiếm tài nguyên)
        }
      } else {
        // Giá trị hiện tại là 0, luồng phải đi vào trạng thái ngủ (Sleep) chờ đánh thức.
        // Tránh chiếm dụng CPU 100% như Spinlock.
        Atomics.wait(this.array, this.index, 0);
      }
    }
  }

  signal() {
    // Tăng giá trị semaphore thêm 1 nguyên tố
    Atomics.add(this.array, this.index, 1);
    // Đánh thức tối đa 1 luồng đang ngủ chờ trên semaphore này
    Atomics.notify(this.array, this.index, 1);
  }

  getValue(): number {
    return Atomics.load(this.array, this.index);
  }
}

/**
 * Định nghĩa cấu trúc vùng nhớ dùng chung (Shared Memory Map)
 * - Index 0: Semaphore `mutex` (Khởi tạo = 1)
 * - Index 1: Semaphore `empty` (Khởi tạo = BUFFER_SIZE = 5)
 * - Index 2: Semaphore `full`  (Khởi tạo = 0)
 * - Index 3: Con trỏ ghi `in` (Vị trí Producer ghi hàng tiếp theo)
 * - Index 4: Con trỏ đọc `out` (Vị trí Consumer lấy hàng tiếp theo)
 * - Index 5 -> 9: Mảng buffer lưu trữ sản phẩm (5 phần tử số nguyên)
 */
interface WorkerConfig {
  sharedBuffer: SharedArrayBuffer;
  role: 'producer' | 'consumer';
}

if (isMainThread) {
  main();
} else {
  runWorker();
}

async function main() {
  console.log('================================================================');
  console.log('DEMO: BAI TOAN PRODUCER - CONSUMER BANG SEMAPHORES');
  console.log(`Cau hinh: Buffer Size = ${BUFFER_SIZE}, Total Items = ${TOTAL_ITEMS}`);
  console.log('================================================================\n');

  // Khởi tạo vùng nhớ dùng chung: 10 integers * 4 bytes = 40 bytes
  const sharedBuffer = new SharedArrayBuffer(40);
  const sharedArray = new Int32Array(sharedBuffer);

  // Khởi tạo Semaphores
  new Semaphore(sharedBuffer, 0, 1);           // mutex = 1
  new Semaphore(sharedBuffer, 1, BUFFER_SIZE); // empty = 5
  new Semaphore(sharedBuffer, 2, 0);           // full = 0
  
  // Khởi tạo con trỏ hàng đợi
  sharedArray[3] = 0; // in = 0
  sharedArray[4] = 0; // out = 0

  // Khởi tạo Buffer trống
  for (let i = 5; i < 10; i++) {
    sharedArray[i] = -1;
  }

  const runWorkerThread = (role: 'producer' | 'consumer'): Promise<void> => {
    return new Promise((resolve) => {
      const worker = new Worker(__filename, {
        workerData: { sharedBuffer, role } as WorkerConfig
      });
      worker.on('exit', () => resolve());
    });
  };

  console.log('Khoi chay Producer va Consumer luong song song...\n');
  const startTime = Date.now();

  await Promise.all([
    runWorkerThread('producer'),
    runWorkerThread('consumer')
  ]);

  console.log(`\nThoi gian hoan thanh: ${Date.now() - startTime}ms`);
  console.log('Hoan tat giao dịch san pham an toan giua hai luong.');
  console.log('================================================================');
}

function runWorker() {
  const { sharedBuffer, role } = workerData as WorkerConfig;
  const sharedArray = new Int32Array(sharedBuffer);
  
  const mutex = new Semaphore(sharedBuffer, 0);
  const empty = new Semaphore(sharedBuffer, 1);
  const full = new Semaphore(sharedBuffer, 2);

  if (role === 'producer') {
    for (let i = 0; i < TOTAL_ITEMS; i++) {
      // Giả lập thời gian sản xuất sản phẩm ngẫu nhiên (50ms - 150ms)
      const delay = Math.floor(Math.random() * 100) + 50;
      busyWait(delay);

      const item = i + 100; // Sản phẩm sản xuất ra là một ID số nguyên (100, 101,...)

      // Thực thi giải thuật Producer bằng Semaphore
      empty.wait(); // Chờ đến khi buffer có chỗ trống
      mutex.wait(); // Chờ đến khi độc chiếm được buffer (Critical Section)

      // Vùng Critical Section: Ghi sản phẩm vào Buffer
      const writePos = sharedArray[3]; // in
      sharedArray[5 + writePos] = item;
      sharedArray[3] = (writePos + 1) % BUFFER_SIZE; // tịnh tiến in

      console.log(`[PRODUCER] Da san xuat va ghi san pham: ${item} vao index: ${writePos} | Buffer hien tai: ${getBufferState(sharedArray)}`);

      mutex.signal(); // Giải phóng độc chiếm
      full.signal();  // Báo hiệu cho Consumer rằng có thêm sản phẩm mới
    }
  } else {
    for (let i = 0; i < TOTAL_ITEMS; i++) {
      // Giả lập thời gian tiêu thụ sản phẩm ngẫu nhiên (100ms - 250ms)
      const delay = Math.floor(Math.random() * 150) + 100;
      busyWait(delay);

      // Thực thi giải thuật Consumer bằng Semaphore
      full.wait();  // Chờ đến khi buffer có sản phẩm
      mutex.wait(); // Chờ đến khi độc chiếm được buffer (Critical Section)

      // Vùng Critical Section: Lấy sản phẩm từ Buffer
      const readPos = sharedArray[4]; // out
      const item = sharedArray[5 + readPos];
      sharedArray[5 + readPos] = -1; // Đặt lại giá trị rỗng (-1)
      sharedArray[4] = (readPos + 1) % BUFFER_SIZE; // tịnh tiến out

      console.log(`[CONSUMER] Da lay va tieu thu san pham: ${item} tu index: ${readPos} | Buffer hien tai: ${getBufferState(sharedArray)}`);

      mutex.signal();  // Giải phóng độc chiếm
      empty.signal(); // Báo hiệu cho Producer rằng có thêm ô trống trong buffer
    }
  }

  process.exit(0);
}

// In trạng thái hiện tại của buffer
function getBufferState(array: Int32Array): string {
  const items: number[] = [];
  for (let i = 5; i < 10; i++) {
    items.push(array[i]);
  }
  return `[${items.map(x => x === -1 ? '_' : x).join(', ')}]`;
}

// Hàm giả lập tính toán bận (Busy waiting) để tạo độ trễ trong Worker
function busyWait(ms: number) {
  const start = Date.now();
  while (Date.now() - start < ms) {
    // Do nothing
  }
}
