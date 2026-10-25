//! Bounded in-memory queue between adapters and the transport thread.
//!
//! `std::sync::mpsc::sync_channel` provides bounded semantics: when the pipe
//! is full the producer blocks (backpressure) and the attempt is counted, so
//! pressure is always observable in health.

use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::mpsc::{sync_channel, Receiver, RecvError, SyncSender, TrySendError};
use std::sync::{Arc, Mutex};

pub struct BoundedQueue<T> {
    sender: SyncSender<T>,
    receiver: Mutex<Receiver<T>>,
    backpressure_events: Arc<AtomicU64>,
    capacity: usize,
}

impl<T> BoundedQueue<T> {
    pub fn new(capacity: usize) -> Self {
        let capacity = capacity.max(1);
        let (sender, receiver) = sync_channel(capacity);
        Self {
            sender,
            receiver: Mutex::new(receiver),
            backpressure_events: Arc::new(AtomicU64::new(0)),
            capacity,
        }
    }

    pub fn capacity(&self) -> usize {
        self.capacity
    }

    /// A cloneable producer handle for multi-threaded adapters.
    pub fn handle(&self) -> QueueHandle<T> {
        QueueHandle {
            sender: self.sender.clone(),
            backpressure_events: Arc::clone(&self.backpressure_events),
        }
    }

    pub fn recv(&self) -> Result<T, RecvError> {
        self.receiver
            .lock()
            .expect("queue receiver poisoned")
            .recv()
    }

    pub fn try_recv(&self) -> Option<T> {
        self.receiver
            .lock()
            .expect("queue receiver poisoned")
            .try_recv()
            .ok()
    }

    pub fn backpressure_events(&self) -> u64 {
        self.backpressure_events.load(Ordering::Relaxed)
    }
}

pub struct QueueHandle<T> {
    sender: SyncSender<T>,
    backpressure_events: Arc<AtomicU64>,
}

impl<T> QueueHandle<T> {
    /// Send with backpressure accounting: blocks while the queue is full.
    pub fn send(&self, item: T) -> Result<(), RecvError> {
        match self.sender.try_send(item) {
            Ok(()) => Ok(()),
            Err(TrySendError::Full(item)) => {
                self.backpressure_events.fetch_add(1, Ordering::Relaxed);
                self.sender.send(item).map_err(|_| RecvError)
            }
            Err(TrySendError::Disconnected(_)) => Err(RecvError),
        }
    }

    /// Non-blocking send returning the item when the queue is full or the
    /// receiver is gone. Used by the live pipeline's throttle loop so
    /// pressure is observable without ever dropping a record.
    pub fn try_send(&self, item: T) -> Result<(), T> {
        match self.sender.try_send(item) {
            Ok(()) => Ok(()),
            Err(TrySendError::Full(item)) | Err(TrySendError::Disconnected(item)) => Err(item),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn full_queue_blocks_and_counts_backpressure() {
        let queue = BoundedQueue::new(1);
        let handle = queue.handle();
        handle.send("first").unwrap();
        assert_eq!(queue.backpressure_events(), 0);
        let blocked = std::thread::spawn(move || {
            handle.send("second").unwrap();
        });
        // Give the producer a moment to hit the full queue.
        std::thread::sleep(std::time::Duration::from_millis(50));
        assert!(
            queue.backpressure_events() >= 1,
            "pressure must be observable"
        );
        // Drain unblocks the producer.
        assert_eq!(queue.recv().unwrap(), "first");
        blocked.join().unwrap();
        assert_eq!(queue.recv().unwrap(), "second");
    }

    #[test]
    fn capacity_is_always_at_least_one() {
        let queue = BoundedQueue::<u8>::new(0);
        assert_eq!(queue.capacity(), 1);
    }
}
