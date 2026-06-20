/**
 * KHÁI NIỆM (CONCEPT):
 * Race Condition (Tranh chấp tài nguyên) xảy ra trong môi trường thực thi đồng thời (concurrency)
 * khi nhiều luồng thực thi (threads) truy cập và sửa đổi một vùng nhớ dùng chung (Shared Memory)
 * cùng một lúc, dẫn đến kết quả cuối cùng phụ thuộc vào thứ tự lập lịch (scheduling) của hệ điều hành.
 *
 * LUỒNG HOẠT ĐỘNG (WORKFLOW):
 * 1. Luồng chính (Main Thread) khởi tạo SharedArrayBuffer (4 bytes) dùng chung và gán giá trị bằng 0.
 * 2. TEST 1 (Không đồng bộ): Spawn 4 luồng Worker chạy song song. Mỗi luồng tăng biến đếm chung lên 250,000 lần
 *    bằng toán tử ++ thông thường (phi nguyên tố: Đọc -> Sửa -> Ghi).
 *    Kết quả: Hao hụt dữ liệu lớn vì các thao tác Đọc/Ghi đè chéo lên nhau.
 * 3. TEST 2 (Đồng bộ): Spawn 4 luồng Worker mới. Mỗi luồng tăng biến đếm chung lên 250,000 lần
 *    bằng thao tác nguyên tử Atomics.add().
 *    Kết quả: Đạt chính xác 1,000,000 / 1,000,000 nhờ Atomics khóa vùng nhớ trong chu kỳ Đọc-Sửa-Ghi.
 */

import { Worker, isMainThread, workerData } from 'node:worker_threads';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);

// Số lượng luồng song song (Workers) và số lần tăng trong mỗi luồng
const NUM_WORKERS = 4;
const ITERATIONS_PER_WORKER = 250000;
const EXPECTED_SUM = NUM_WORKERS * ITERATIONS_PER_WORKER;

/**
 * Kiểu dữ liệu cấu hình gửi cho Worker
 */
interface WorkerConfig {
  sharedBuffer: SharedArrayBuffer;
  mode: 'unsync' | 'sync';
  iterations: number;
}

if (isMainThread) {
  main();
} else {
  runWorker();
}

/**
 * Hàm khởi tạo và quản lý các luồng ở luồng chính (Main Thread)
 */
async function main() {
  console.log('================================================================');
  console.log('DEMO: DONG BO HOA TIEN TRINH & TRANH CHAP TAI NGUYEN (RACE CONDITION)');
  console.log(`Cau hinh: ${NUM_WORKERS} Threads, moi Thread lap ${ITERATIONS_PER_WORKER.toLocaleString()} lan.`);
  console.log(`Ket qua ky vong (Expected): ${EXPECTED_SUM.toLocaleString()}`);
  console.log('================================================================\n');

  // 1. Chạy demo không đồng bộ (Gây ra Race Condition)
  console.log('--- TEST 1: CHAY KHONG DONG BO (UNSYNCHRONIZED - RACE CONDITION) ---');
  console.log('Dang chay...');
  const resultUnsync = await runTest('unsync');
  const lossUnsync = EXPECTED_SUM - resultUnsync;
  const lossPercentage = ((lossUnsync / EXPECTED_SUM) * 100).toFixed(2);
  console.log(`Ket qua thuc te (Actual):   ${resultUnsync.toLocaleString()}`);
  console.log(`So luong du lieu bi loi/mat: ${lossUnsync.toLocaleString()} (${lossPercentage}% hao hut)`);
  console.log(lossUnsync > 0 
    ? '[LOI] THANH CONG MINH HOA RACE CONDITION: Ket qua sai lech do cac luong ghi de len nhau!' 
    : '[CANH BAO] Canh bao: Loi khong xay ra (co thi do CPU qua nhanh hoac so vong lap it). Hay thu tang vong lap.'
  );
  console.log('\n----------------------------------------------------------------\n');

  // 2. Chạy demo có đồng bộ (Ngăn ngừa Race Condition)
  console.log('--- TEST 2: CHAY CO DONG BO (SYNCHRONIZED - PREVENTION USING ATOMICS) ---');
  console.log('Dang chay...');
  const resultSync = await runTest('sync');
  const lossSync = EXPECTED_SUM - resultSync;
  console.log(`Ket qua thuc te (Actual):   ${resultSync.toLocaleString()}`);
  console.log(`So luong du lieu bi loi/mat: ${lossSync.toLocaleString()}`);
  console.log(lossSync === 0 
    ? '[OK] THANH CONG NGAN NGUA: Co che Atomic bao ve vung nho dung chung, ket qua chinh xac 100%!' 
    : '[LOI] LOI: Co che dong bo khong hoat dong dung.'
  );
  console.log('\n================================================================');
}

/**
 * Tạo các Worker và đợi chúng hoàn thành công việc
 */
function runTest(mode: 'unsync' | 'sync'): Promise<number> {
  return new Promise((resolve) => {
    // Cấp phát vùng nhớ dùng chung: 4 bytes (đủ cho 1 số nguyên 32-bit)
    const sharedBuffer = new SharedArrayBuffer(4);
    const sharedArray = new Int32Array(sharedBuffer);
    sharedArray[0] = 0; // Khởi tạo giá trị bằng 0

    let completedWorkers = 0;
    const workers: Worker[] = [];

    for (let i = 0; i < NUM_WORKERS; i++) {
      const workerConfig: WorkerConfig = {
        sharedBuffer,
        mode,
        iterations: ITERATIONS_PER_WORKER,
      };

      const worker = new Worker(__filename, {
        workerData: workerConfig,
      });

      worker.on('exit', () => {
        completedWorkers++;
        if (completedWorkers === NUM_WORKERS) {
          // Khi tất cả workers hoàn thành, đọc giá trị cuối cùng từ bộ nhớ dùng chung
          resolve(sharedArray[0]);
        }
      });

      workers.push(worker);
    }
  });
}

/**
 * Code thực thi của Worker Thread
 */
function runWorker() {
  const { sharedBuffer, mode, iterations } = workerData as WorkerConfig;
  const sharedArray = new Int32Array(sharedBuffer);

  if (mode === 'unsync') {
    // KHÔNG ĐỒNG BỘ:
    // Phép toán sharedArray[0]++ trong mã máy gồm 3 bước:
    //   1. Đọc giá trị từ RAM vào thanh ghi (Register) của CPU.
    //   2. Tăng giá trị thanh ghi lên 1.
    //   3. Ghi giá trị từ thanh ghi ngược lại RAM.
    // Nếu hai luồng cùng đọc một giá trị cũ rồi cùng ghi đè lên nhau, một thao tác cộng sẽ bị mất.
    for (let i = 0; i < iterations; i++) {
      sharedArray[0]++;
    }
  } else {
    // ĐỒNG BỘ BẰNG ATOMICS:
    // Atomics.add đảm bảo thao tác Đọc-Tăng-Ghi là một "giao dịch" nguyên tố (atomic operation) không thể bị chia cắt.
    // CPU sẽ khóa bus bộ nhớ cho địa chỉ này cho đến khi thao tác hoàn thành.
    for (let i = 0; i < iterations; i++) {
      Atomics.add(sharedArray, 0, 1);
    }
  }

  process.exit(0);
}

