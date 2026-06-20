/**
 * KHÁI NIỆM (CONCEPT):
 * Bài toán Triết gia ăn tối (Dining Philosophers) mô tả xung đột đồng bộ hóa và bế tắc (Deadlock)
 * khi 5 triết gia ngồi ăn và chia sẻ 5 chiếc đũa. Nếu mỗi người cần 2 đũa để ăn, việc tất cả cùng giữ 1 đũa
 * và chờ chiếc còn lại sẽ tạo ra chu kỳ đợi vòng tròn (Circular Wait), dẫn đến Deadlock.
 * Giải pháp khắc phục (Resource Ordering): Buộc tất cả triết gia nhặt chiếc đũa có index nhỏ hơn trước.
 * Triết gia cuối cùng sẽ đổi thứ tự nhặt đũa (phải trước, trái sau), bẻ gãy chu kỳ Circular Wait.
 *
 * LUỒNG HOẠT ĐỘNG (WORKFLOW):
 * 1. Khởi tạo Shared Memory lưu trạng thái 5 chiếc đũa (Semaphore), số lần ăn của 5 triết gia và số đũa đang cầm.
 * 2. Khởi chạy 5 luồng Worker tương ứng với 5 triết gia chạy song song.
 * 3. Chế độ DEADLOCK: Mỗi triết gia nhặt đũa trái trước, đợi 100ms, rồi nhặt đũa phải.
 *    Kết quả: Luồng giám sát (Monitor) phát hiện cả 5 triết gia đều đang cầm 1 đũa và bế tắc. Chương trình kết thúc cưỡng bức.
 * 4. Chế độ PREVENT: Mỗi triết gia nhặt đũa có index nhỏ hơn trước.
 *    Kết quả: Triết gia luân phiên ăn đủ 5 lần thành công, kết thúc chương trình an toàn, không có deadlock.
 */

import { Worker, isMainThread, workerData } from 'node:worker_threads';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);

const NUM_PHILOSOPHERS = 5;
const EAT_LIMIT = 5; // Số lần mỗi triết gia cần ăn để hoàn thành (ở chế độ Prevent)

/**
 * Lớp Semaphore tự chế từ Atomics.wait/notify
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
        if (Atomics.compareExchange(this.array, this.index, current, current - 1) === current) {
          return;
        }
      } else {
        Atomics.wait(this.array, this.index, 0);
      }
    }
  }

  signal() {
    Atomics.add(this.array, this.index, 1);
    Atomics.notify(this.array, this.index, 1);
  }
}

interface WorkerConfig {
  sharedBuffer: SharedArrayBuffer;
  id: number;
  mode: 'deadlock' | 'prevent';
}

if (isMainThread) {
  main();
} else {
  runWorker();
}

async function main() {
  const modeArg = process.argv[2] === 'prevent' ? 'prevent' : 'deadlock';

  console.log('================================================================');
  console.log('DEMO: BAI TOAN TRIET GIA AN TOI (DINING PHILOSOPHERS) & DEADLOCK');
  console.log(`Che do chay: ${modeArg.toUpperCase()}`);
  console.log('================================================================\n');

  // Khởi tạo vùng nhớ dùng chung (48 bytes):
  // - Index 0 -> 4: 5 đũa (Semaphores, khởi tạo = 1)
  // - Index 5 -> 9: Số lần ăn của 5 triết gia
  // - Index 10: Số triết gia đang cầm đúng 1 chiếc đũa (dùng để phát hiện deadlock)
  const sharedBuffer = new SharedArrayBuffer(48);
  const sharedArray = new Int32Array(sharedBuffer);

  // Khởi tạo đũa
  for (let i = 0; i < NUM_PHILOSOPHERS; i++) {
    new Semaphore(sharedBuffer, i, 1); // Đũa có sẵn
    sharedArray[5 + i] = 0;           // Đếm số lần ăn = 0
  }
  sharedArray[10] = 0; // count holding = 0

  const workers: Worker[] = [];
  const startPhilosopher = (id: number): Worker => {
    const worker = new Worker(__filename, {
      workerData: { sharedBuffer, id, mode: modeArg } as WorkerConfig
    });
    return worker;
  };

  for (let i = 0; i < NUM_PHILOSOPHERS; i++) {
    workers.push(startPhilosopher(i));
  }

  if (modeArg === 'deadlock') {
    // Trong chế độ deadlock, ta sẽ quan sát xem có bị bế tắc hoàn toàn không
    // Phát hiện bế tắc: Nếu 5 triết gia đều đang cầm 1 chiếc đũa (sharedArray[10] === 5)
    // Hoặc kiểm tra định kỳ sau vài giây
    const checkInterval = setInterval(() => {
      const holdingOneChopstick = Atomics.load(sharedArray, 10);
      console.log(`[MONITOR] So triet gia dang cam 1 chiec dua va doi: ${holdingOneChopstick}/${NUM_PHILOSOPHERS}`);
      
      if (holdingOneChopstick === NUM_PHILOSOPHERS) {
        console.log('\n[DEADLOCK DETECTED] PHAT HIEN BE TAC:');
        console.log('Tat ca 5 triet gia deu dang cam dua ben trai cua minh va cho dua ben phai vo han.');
        console.log('Phép lap lich da xay ra truong hop xau nhat (Circular Wait - Cho doi vong tron).');
        console.log('Tien hanh giai phong cac luong va dung chuong trinh...');
        clearInterval(checkInterval);
        
        // Buộc dừng các workers
        for (const w of workers) {
          w.terminate();
        }
        console.log('\n[GIAI PHAP] Hay chay lai chuong trinh voi che do prevent:');
        console.log('   npx tsx dining-philosophers.ts prevent');
        console.log('================================================================');
        process.exit(0);
      }
    }, 1000);

    // Đề phòng nếu không tự phát hiện deadlock, tắt sau 10 giây
    setTimeout(() => {
      clearInterval(checkInterval);
      for (const w of workers) {
        w.terminate();
      }
      console.log('\n[KET THUC] Ket thuc test sau thoi gian cho.');
      process.exit(0);
    }, 10000);

  } else {
    // Chế độ Prevention
    // Đợi các triết gia ăn đủ EAT_LIMIT lần rồi thoát
    console.log('Cac triet gia se an luan phien va ket thuc khi moi nguoi an du 5 lan.\n');
    
    await Promise.all(workers.map(w => new Promise<void>(resolve => {
      w.on('exit', () => resolve());
    })));

    console.log('\n[OK] KET THUC THANH CONG: Khong xay ra Deadlock!');
    console.log('Thong ke so lan an cua moi triet gia:');
    for (let i = 0; i < NUM_PHILOSOPHERS; i++) {
      console.log(`- Triet gia ${i}: ${sharedArray[5 + i]} lan`);
    }
    console.log('================================================================');
  }
}

function runWorker() {
  const { sharedBuffer, id, mode } = workerData as WorkerConfig;
  const sharedArray = new Int32Array(sharedBuffer);

  const leftChopstickIndex = id;
  const rightChopstickIndex = (id + 1) % NUM_PHILOSOPHERS;

  const leftChopstick = new Semaphore(sharedBuffer, leftChopstickIndex);
  const rightChopstick = new Semaphore(sharedBuffer, rightChopstickIndex);

  const eatCount = () => sharedArray[5 + id];
  const incrementEat = () => sharedArray[5 + id]++;

  if (mode === 'deadlock') {
    // KICH BAN GAY RA DEADLOCK:
    // Tat ca triet gia cung nhặt đũa bên trái truoc, sau do cho đũa bên phải
    while (true) {
      // 1. Suy nghĩ
      busyWait(Math.floor(Math.random() * 50) + 10);

      // 2. Nhặt đũa trái
      leftChopstick.wait();
      // Tăng số triết gia đang giữ 1 đũa
      Atomics.add(sharedArray, 10, 1);
      console.log(`[Triet gia ${id}] Da nhat dua Trai (${leftChopstickIndex}). Dang cho dua Phai...`);

      // Giả lập trễ nhỏ để đảm bảo tất cả đều kịp nhặt đũa trái trước khi có ai nhặt đũa phải
      busyWait(100);

      // 3. Nhặt đũa phải
      rightChopstick.wait();
      // Nếu nhặt được cả hai đũa (trong trường hợp hiếm hoi không deadlock ngay)
      Atomics.sub(sharedArray, 10, 1);

      // 4. Ăn
      console.log(`[Triet gia ${id}] --- DANG AN ---`);
      busyWait(50);

      // 5. Đặt đũa xuống
      leftChopstick.signal();
      rightChopstick.signal();
    }
  } else {
    // KICH BAN PHONG NGUA DEADLOCK (Resource Ordering):
    // Triet gia luon nhặt đũa co chi so (index) thấp hơn truoc.
    // Vi vay, triet gia cuoi cung (id = 4) co dua trai la 4, dua phai la 0.
    // Anh ta se nhat dua 0 (dua phai) truoc khi nhat dua 4 (dua trai).
    // Dieu nay be gay Circular Wait!
    const firstChopstick = leftChopstickIndex < rightChopstickIndex ? leftChopstick : rightChopstick;
    const secondChopstick = leftChopstickIndex < rightChopstickIndex ? rightChopstick : leftChopstick;

    const firstIndex = leftChopstickIndex < rightChopstickIndex ? leftChopstickIndex : rightChopstickIndex;
    const secondIndex = leftChopstickIndex < rightChopstickIndex ? rightChopstickIndex : leftChopstickIndex;

    while (eatCount() < EAT_LIMIT) {
      // 1. Suy nghĩ
      busyWait(Math.floor(Math.random() * 100) + 20);

      // 2. Nhặt đũa đầu tiên (index thấp hơn)
      firstChopstick.wait();
      // 3. Nhặt đũa thứ hai (index cao hơn)
      secondChopstick.wait();

      // 4. Ăn
      incrementEat();
      console.log(`[Triet gia ${id}] --- DANG AN --- (Lan thu ${eatCount()})`);
      busyWait(Math.floor(Math.random() * 80) + 30);

      // 5. Đặt đũa xuống
      secondChopstick.signal();
      firstChopstick.signal();
    }
  }

  process.exit(0);
}

function busyWait(ms: number) {
  const start = Date.now();
  while (Date.now() - start < ms) {}
}
