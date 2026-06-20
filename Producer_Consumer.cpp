#include <iostream>
#include <thread>
#include <mutex>
#include <condition_variable>
#include <vector>
#include <chrono>
#include <cstdlib>

using namespace std;

const int BUFFER_SIZE = 5;
const int TOTAL_ITEMS = 20;

/*
 * Lớp Semaphore tự xây dựng
 */
class Semaphore {
private:
    int value;
    mutex mtx;
    condition_variable cv;

public:
    Semaphore(int init) : value(init) {}

    void wait() {
        unique_lock<mutex> lock(mtx);

        while (value == 0)
            cv.wait(lock);

        value--;
    }

    void signal() {
        unique_lock<mutex> lock(mtx);
        value++;
        cv.notify_one();
    }

    int getValue() {
        unique_lock<mutex> lock(mtx);
        return value;
    }
};

/*
 * Shared Buffer
 */
vector<int> buffer(BUFFER_SIZE, -1);

int inPos = 0;
int outPos = 0;

/*
 * Semaphores
 */
Semaphore mutexSem(1);
Semaphore emptySem(BUFFER_SIZE);
Semaphore fullSem(0);

/*
 * Hiển thị trạng thái buffer
 */
string getBufferState() {
    string result = "[";

    for (int i = 0; i < BUFFER_SIZE; i++) {
        if (buffer[i] == -1)
            result += "_";
        else
            result += to_string(buffer[i]);

        if (i != BUFFER_SIZE - 1)
            result += ", ";
    }

    result += "]";
    return result;
}

/*
 * Producer
 */
void producer() {
    for (int i = 0; i < TOTAL_ITEMS; i++) {

        int delay = rand() % 100 + 50;
        this_thread::sleep_for(chrono::milliseconds(delay));

        int item = i + 100;

        emptySem.wait();
        mutexSem.wait();

        // Critical Section
        int writePos = inPos;

        buffer[writePos] = item;
        inPos = (inPos + 1) % BUFFER_SIZE;

        cout << "[PRODUCER] Da san xuat va ghi san pham: "
             << item
             << " vao index: "
             << writePos
             << " | Buffer hien tai: "
             << getBufferState()
             << endl;

        mutexSem.signal();
        fullSem.signal();
    }
}

/*
 * Consumer
 */
void consumer() {
    for (int i = 0; i < TOTAL_ITEMS; i++) {

        int delay = rand() % 150 + 100;
        this_thread::sleep_for(chrono::milliseconds(delay));

        fullSem.wait();
        mutexSem.wait();

        // Critical Section
        int readPos = outPos;

        int item = buffer[readPos];
        buffer[readPos] = -1;

        outPos = (outPos + 1) % BUFFER_SIZE;

        cout << "[CONSUMER] Da lay va tieu thu san pham: "
             << item
             << " tu index: "
             << readPos
             << " | Buffer hien tai: "
             << getBufferState()
             << endl;

        mutexSem.signal();
        emptySem.signal();
    }
}

int main() {
    srand(time(nullptr));

    cout << "=====================================================\n";
    cout << "DEMO: PRODUCER - CONSUMER BANG SEMAPHORE\n";
    cout << "Buffer Size = " << BUFFER_SIZE << endl;
    cout << "Total Items = " << TOTAL_ITEMS << endl;
    cout << "=====================================================\n\n";

    auto start = chrono::steady_clock::now();

    thread producerThread(producer);
    thread consumerThread(consumer);

    producerThread.join();
    consumerThread.join();

    auto end = chrono::steady_clock::now();

    cout << "\n=====================================================\n";
    cout << "Hoan thanh giao dich san pham an toan giua hai luong.\n";

    cout << "Thoi gian thuc thi: "
         << chrono::duration_cast<chrono::milliseconds>(end - start).count()
         << " ms\n";

    cout << "=====================================================\n";

    return 0;
}