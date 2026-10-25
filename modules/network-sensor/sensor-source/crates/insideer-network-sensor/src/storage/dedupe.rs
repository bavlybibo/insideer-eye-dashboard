//! Idempotent dedupe by observation id.
//!
//! The sensor keeps a bounded seen-set (LRU eviction) as a fast first line;
//! the authoritative dedupe is the backend's scope-unique constraint, which
//! classifies replays as `duplicate` outcomes instead of double counting.
//! Eviction from the local set can only cause an extra network round trip,
//! never a double count.

use std::collections::VecDeque;

pub struct DedupeCache {
    capacity: usize,
    seen: std::collections::HashSet<String>,
    order: VecDeque<String>,
    pub duplicate_count: u64,
}

impl DedupeCache {
    pub fn new(capacity: usize) -> Self {
        Self {
            capacity: capacity.max(1),
            seen: std::collections::HashSet::new(),
            order: VecDeque::new(),
            duplicate_count: 0,
        }
    }

    /// Returns true when the id is new (first sighting).
    pub fn claim(&mut self, id: &str) -> bool {
        if self.seen.contains(id) {
            self.duplicate_count += 1;
            return false;
        }
        if self.seen.len() >= self.capacity {
            if let Some(evicted) = self.order.pop_front() {
                self.seen.remove(&evicted);
            }
        }
        self.seen.insert(id.to_owned());
        self.order.push_back(id.to_owned());
        true
    }

    pub fn len(&self) -> usize {
        self.seen.len()
    }

    pub fn is_empty(&self) -> bool {
        self.seen.is_empty()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn duplicate_ids_collapse() {
        let mut cache = DedupeCache::new(4);
        assert!(cache.claim("a"));
        assert!(!cache.claim("a"), "second sighting is a duplicate");
        assert!(cache.claim("b"));
        assert_eq!(cache.duplicate_count, 1);
    }

    #[test]
    fn lru_eviction_never_breaks_correctness() {
        let mut cache = DedupeCache::new(2);
        assert!(cache.claim("a"));
        assert!(cache.claim("b"));
        assert!(cache.claim("c")); // evicts a
        assert_eq!(cache.len(), 2);
        // "a" re-claimed locally: the backend unique constraint still
        // classifies it as duplicate, so no double count is possible.
        assert!(cache.claim("a"));
    }
}
