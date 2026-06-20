#include <iostream>
#include <thread>
#include <vector>
#include <atomic>
#include <chrono>

using namespace std;

const int NUM_WORKERS = 4;
const int ITERATIONS_PER_WORKER = 200000;
const int EXPECTED_SUM = NUM_WORKERS * ITERATIONS_PER_WORKER;

/*
 * Spinlock sử dụng Compare-And-Swap (CAS)
 */
class Spinlock {
private:
    atomic<int> lockFlag;

public:
    Spinlock() : lockFlag(0) {}

    void lock() {
        int expected;

        while (true) {
            expected = 0;

            if (lockFlag.compare_exchange_strong(expected, 1)) {
                return;
            }
        }
    }

    void unlock() {
        lockFlag.store(0);
    }
};

/*
 * Biến dùng chung
 */
long long counterNoLock = 0;
long long counterSpinlock = 0;

Spinlock spinlock;

/*
 * TEST 1: Không dùng khóa
 */
void workerNoLock() {
    for (int i = 0; i < ITERATIONS_PER_WORKER; i++) {
        counterNoLock++;
    }
}

/*
 * TEST 2: Dùng Spinlock
 */
void workerSpinlock() {
    for (int i = 0; i < ITERATIONS_PER_WORKER; i++) {

        spinlock.lock();

        // Critical Section
        counterSpinlock++;

        spinlock.unlock();
    }
}

int main() {

    cout << "=========================================================\n";
    cout << "DEMO: COMPARE-AND-SWAP (CAS) & SPINLOCK\n";
    cout << "So Thread: " << NUM_WORKERS << endl;
    cout << "Moi Thread lap: "
         << ITERATIONS_PER_WORKER << endl;
    cout << "Expected Result: "
         << EXPECTED_SUM << endl;
    cout << "=========================================================\n\n";

    /*
     * TEST 1
     */
    cout << "--- TEST 1: KHONG DUNG KHOA (NO LOCK) ---\n";

    counterNoLock = 0;

    vector<thread> threads1;

    for (int i = 0; i < NUM_WORKERS; i++) {
        threads1.emplace_back(workerNoLock);
    }

    for (auto &t : threads1) {
        t.join();
    }

    cout << "Ket qua thuc te : "
         << counterNoLock
         << endl;

    cout << "Hao hut du lieu : "
         << EXPECTED_SUM - counterNoLock
         << endl;

    if (counterNoLock != EXPECTED_SUM)
        cout << "[LOI] Race Condition xay ra!\n";
    else
        cout << "[OK] Khong co loi.\n";

    cout << "\n---------------------------------------------------------\n\n";

    /*
     * TEST 2
     */
    cout << "--- TEST 2: DUNG SPINLOCK (CAS) ---\n";

    counterSpinlock = 0;

    auto start =
        chrono::high_resolution_clock::now();

    vector<thread> threads2;

    for (int i = 0; i < NUM_WORKERS; i++) {
        threads2.emplace_back(workerSpinlock);
    }

    for (auto &t : threads2) {
        t.join();
    }

    auto end =
        chrono::high_resolution_clock::now();

    auto duration =
        chrono::duration_cast<chrono::milliseconds>(
            end - start);

    cout << "Thoi gian chay : "
         << duration.count()
         << " ms\n";

    cout << "Ket qua thuc te : "
         << counterSpinlock
         << endl;

    cout << "Hao hut du lieu : "
         << EXPECTED_SUM - counterSpinlock
         << endl;

    if (counterSpinlock == EXPECTED_SUM)
        cout << "[OK] Spinlock ngan chan Race Condition thanh cong!\n";
    else
        cout << "[LOI] Lock hoat dong sai.\n";

    cout << "\n=========================================================\n";

    return 0;
}