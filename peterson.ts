/**
 * KHÁI NIỆM (CONCEPT):
 * Giải thuật Peterson (Peterson's Solution) là một giải thuật đồng bộ hóa phần mềm kinh điển
 * dành cho hai tiến trình/luồng chạy song song truy cập vào vùng tới hạn (Critical Section).
 * Giải thuật thỏa mãn 3 tiêu chí cốt lõi:
 * 1. Tương hỗ (Mutual Exclusion): Chỉ 1 tiến trình được ở trong Critical Section tại một thời điểm.
 * 2. Tiến triển (Progress): Quyết định tiến trình vào Critical Section không bị trì hoãn vô hạn.
 * 3. Chờ đợi giới hạn (Bounded Waiting): Không tiến trình nào phải chờ vô hạn để được vào Critical Section.
 *
 * LUỒNG HOẠT ĐỘNG (WORKFLOW):
 * 1. Khởi tạo vùng nhớ dùng chung bao gồm `flag[0]`, `flag[1]`, `turn` và `counter`.
 * 2. Luồng chính chạy song song 2 luồng con Worker 0 và Worker 1.
 * 3. Mỗi Worker muốn vào Critical Section để tăng `counter` bằng ++ phi nguyên tố.
 * 4. Trước khi vào, Worker đặt flag của mình là 1 (muốn vào) và nhường lượt (gán turn = đối thủ).
 * 5. Worker lặp (spin) chờ nếu đối thủ vẫn muốn vào (flag = 1) và đang đến lượt đối thủ (turn == đối thủ).
 * 6. Sau khi chạy xong Critical Section, Worker gán flag của mình là 0 (thoát) để nhường đối thủ.
 * 7. Kiểm chứng: Kết quả counter chính xác tuyệt đối mà không có hao hụt dữ liệu.
 */

import { Worker, isMainThread, workerData } from 'node:worker_threads';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);

// Số vòng lặp mỗi luồng muốn vào Critical Section
const ITERATIONS = 100000;
const EXPECTED_SUM = 2 * ITERATIONS;

/**
 * Cấu trúc phân bổ bộ nhớ dùng chung (Shared Memory Map)
 * - Index 0: flag[0] (1: Thread 0 muốn vào, 0: không muốn)
 * - Index 1: flag[1] (1: Thread 1 muốn vào, 0: không muốn)
 * - Index 2: turn (Giá trị 0 hoặc 1, xác định lượt của luồng nào)
 * - Index 3: counter (Biến đếm chung cần bảo vệ trong Critical Section)
 */
interface WorkerConfig {
  sharedBuffer: SharedArrayBuffer;
  id: number; // 0 hoặc 1
}

if (isMainThread) {
  main();
} else {
  runWorker();
}

async function main() {
  console.log('================================================================');
  console.log('DEMO: GIAI THUAT PETERSON (SOFTWARE-BASED SYNCHRONIZATION)');
  console.log(`Cau hinh: 2 Threads song song, moi Thread vao Critical Section ${ITERATIONS.toLocaleString()} lan.`);
  console.log(`Ket qua ky vong (Expected Counter): ${EXPECTED_SUM.toLocaleString()}`);
  console.log('================================================================\n');

  // Khởi tạo vùng nhớ dùng chung (16 bytes = 4 integers 32-bit)
  const sharedBuffer = new SharedArrayBuffer(16);
  const sharedArray = new Int32Array(sharedBuffer);
  sharedArray[0] = 0; // flag[0] = false
  sharedArray[1] = 0; // flag[1] = false
  sharedArray[2] = 0; // turn = 0
  sharedArray[3] = 0; // counter = 0

  console.log('Dang chay 2 luong Thread 0 va Thread 1 tranh chap...');
  const startTime = Date.now();

  const runThread = (id: number): Promise<void> => {
    return new Promise((resolve) => {
      const worker = new Worker(__filename, {
        workerData: { sharedBuffer, id } as WorkerConfig,
      });
      worker.on('exit', () => resolve());
    });
  };

  // Chạy song song 2 luồng cạnh tranh khốc liệt
  await Promise.all([runThread(0), runThread(1)]);
  const duration = Date.now() - startTime;

  const actualSum = sharedArray[3];
  const loss = EXPECTED_SUM - actualSum;

  console.log(`\nThoi gian chay: ${duration}ms`);
  console.log(`Ket qua thuc te (Actual Counter): ${actualSum.toLocaleString()}`);
  console.log(`So luong loi/mat mat du lieu:    ${loss}`);

  if (loss === 0) {
    console.log('[OK] THANH CONG: Giai thuat Peterson dam bao Tương ho (Mutual Exclusion) tuyet doi!');
    console.log('Mac du bien counter duoc tang bang phep ++ khong dong bo (non-atomic), ket qua van chinh xac 100%.');
  } else {
    console.log('[LOI] LOI: Giai thuat Peterson khong hoat dong dung.');
  }
  console.log('================================================================');
}

function runWorker() {
  const { sharedBuffer, id } = workerData as WorkerConfig;
  const sharedArray = new Int32Array(sharedBuffer);

  const otherId = 1 - id;

  for (let i = 0; i < ITERATIONS; i++) {
    // ------------------------------------------------------------
    // ENTRY SECTION (Thuật toán Peterson)
    // ------------------------------------------------------------
    // 1. Khai báo luồng hiện tại muốn vào vùng critical section
    // Chúng ta sử dụng Atomics.store để tạo Memory Barrier, ngăn CPU/Trình biên dịch sắp xếp lại lệnh (instruction reordering)
    Atomics.store(sharedArray, id, 1); 

    // 2. Nhường lượt cho luồng còn lại (Thiết lập turn = otherId)
    Atomics.store(sharedArray, 2, otherId);

    // 3. Busy Waiting (Spinlock): Chờ cho đến khi luồng kia hết muốn vào HOẶC đến lượt mình
    while (
      Atomics.load(sharedArray, otherId) === 1 && 
      Atomics.load(sharedArray, 2) === otherId
    ) {
      // Busy loop
    }

    // ------------------------------------------------------------
    // CRITICAL SECTION (Vùng tới hạn)
    // ------------------------------------------------------------
    // Thực hiện thao tác KHÔNG ĐỒNG BỘ trên biến đếm chung (counter)
    // Nếu không có Peterson, thao tác này chắc chắn bị race condition và mất dữ liệu.
    const currentVal = sharedArray[3];
    // Giả lập xử lý trễ siêu ngắn để tăng xác suất xung đột
    sharedArray[3] = currentVal + 1;

    // ------------------------------------------------------------
    // EXIT SECTION (Vùng thoát)
    // ------------------------------------------------------------
    // Giải phóng cờ báo hiệu không còn nhu cầu vào Critical Section nữa
    Atomics.store(sharedArray, id, 0);

    // REMAINDER SECTION (Vùng còn lại)
  }

  process.exit(0);
}
