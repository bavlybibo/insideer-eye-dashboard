//! Minimal deterministic PCAP writer for replay qualification.
//!
//! Builds a libpcap file containing synthetic Ethernet/IPv4 TCP flows
//! (SYN/SYN-ACK/ACK/data/FIN) and UDP DNS query/response pairs using RFC 5737
//! addresses and `.test` names. Zeek (pinned container) replays this capture
//! and emits conn.log/dns.log; the replay adapter then determinizes UIDs and
//! adapts to canonical records.
//!
//! The capture is deterministic: same scenario, same bytes, same Zeek output
//! modulo Zeek's random UIDs, which the replay adapter normalizes.

use crate::fixturegen::{generate, Scenario};

pub const CLIENT_MAC: [u8; 6] = [0x02, 0x00, 0x5a, 0x00, 0x00, 0x01];
pub const SERVER_MAC: [u8; 6] = [0x02, 0x00, 0x5a, 0x00, 0x00, 0x02];

#[derive(Debug, Clone)]
enum Packet {
    Tcp {
        #[allow(dead_code)]
        ts: f64,
        src: [u8; 4],
        dst: [u8; 4],
        sport: u16,
        dport: u16,
        seq: u32,
        ack: u32,
        flags: u8,
        payload: Vec<u8>,
    },
    Udp {
        #[allow(dead_code)]
        ts: f64,
        src: [u8; 4],
        dst: [u8; 4],
        sport: u16,
        dport: u16,
        payload: Vec<u8>,
    },
}

const TCP_FIN: u8 = 0x01;
const TCP_SYN: u8 = 0x02;
const TCP_ACK: u8 = 0x10;
const TCP_PSH: u8 = 0x08;

fn ipv4_bytes(address: &str) -> [u8; 4] {
    let parts: Vec<u8> = address
        .split('.')
        .filter_map(|part| part.parse().ok())
        .collect();
    [
        parts.first().copied().unwrap_or(0),
        parts.get(1).copied().unwrap_or(0),
        parts.get(2).copied().unwrap_or(0),
        parts.get(3).copied().unwrap_or(0),
    ]
}

fn checksum16(data: &[u8]) -> u16 {
    let mut sum = 0u32;
    for chunk in data.chunks(2) {
        let word = ((chunk[0] as u32) << 8) | *chunk.get(1).unwrap_or(&0) as u32;
        sum += word;
    }
    while sum >> 16 != 0 {
        sum = (sum & 0xFFFF) + (sum >> 16);
    }
    !(sum as u16)
}

/// Build one Ethernet frame for a packet.
fn frame(packet: &Packet) -> Vec<u8> {
    let (src_mac, dst_mac, src_ip, dst_ip, protocol, l4) = match packet {
        Packet::Tcp { src, dst, .. } => {
            (CLIENT_MAC, SERVER_MAC, *src, *dst, 6u8, tcp_segment(packet))
        }
        Packet::Udp { src, dst, .. } => (
            CLIENT_MAC,
            SERVER_MAC,
            *src,
            *dst,
            17u8,
            udp_segment(packet),
        ),
    };
    // A packet from the server gets the reverse MAC order.
    let (eth_src, eth_dst) = match packet {
        Packet::Tcp { src, .. } | Packet::Udp { src, .. } => {
            if src[0] == 192 && src[1] == 0 && src[2] == 2 {
                (CLIENT_MAC, SERVER_MAC)
            } else {
                (SERVER_MAC, CLIENT_MAC)
            }
        }
    };
    let _ = (src_mac, dst_mac);
    let total_length = 20 + l4.len();
    let mut ip = Vec::with_capacity(total_length);
    ip.push(0x45);
    ip.push(0);
    ip.extend_from_slice(&(total_length as u16).to_be_bytes());
    ip.extend_from_slice(&[0, 0]); // identification
    ip.extend_from_slice(&[0x40, 0]); // flags DF, offset
    ip.push(64); // ttl
    ip.push(protocol);
    ip.extend_from_slice(&[0, 0]); // checksum placeholder
    ip.extend_from_slice(&src_ip);
    ip.extend_from_slice(&dst_ip);
    let checksum = checksum16(&ip);
    ip[10..12].copy_from_slice(&checksum.to_be_bytes());

    let mut frame = Vec::with_capacity(14 + total_length);
    frame.extend_from_slice(&eth_dst);
    frame.extend_from_slice(&eth_src);
    frame.extend_from_slice(&[0x08, 0x00]);
    frame.extend_from_slice(&ip);
    frame.extend_from_slice(&l4);
    frame
}

fn tcp_segment(packet: &Packet) -> Vec<u8> {
    let Packet::Tcp {
        src: src_ip,
        dst: dst_ip,
        sport,
        dport,
        seq,
        ack,
        flags,
        payload,
        ..
    } = packet
    else {
        unreachable!()
    };
    let mut segment = Vec::with_capacity(20 + payload.len());
    segment.extend_from_slice(&sport.to_be_bytes());
    segment.extend_from_slice(&dport.to_be_bytes());
    segment.extend_from_slice(&seq.to_be_bytes());
    segment.extend_from_slice(&ack.to_be_bytes());
    segment.push(0x50);
    segment.push(*flags);
    segment.extend_from_slice(&[0x20, 0x00]); // window
    segment.extend_from_slice(&[0, 0]); // checksum (Zeek -C ignores)
    segment.extend_from_slice(&[0, 0]); // urgent
    segment.extend_from_slice(payload);
    let _ = (src_ip, dst_ip);
    segment
}

fn udp_segment(packet: &Packet) -> Vec<u8> {
    let Packet::Udp {
        sport,
        dport,
        payload,
        ..
    } = packet
    else {
        unreachable!()
    };
    let mut segment = Vec::with_capacity(8 + payload.len());
    segment.extend_from_slice(&sport.to_be_bytes());
    segment.extend_from_slice(&dport.to_be_bytes());
    segment.extend_from_slice(&((8 + payload.len()) as u16).to_be_bytes());
    segment.extend_from_slice(&[0, 0]); // checksum 0 = omitted (IPv4)
    segment.extend_from_slice(payload);
    segment
}

/// DNS query payload (RD set, one A question).
fn dns_query(transaction_id: u16, query_name: &str) -> Vec<u8> {
    let mut payload = Vec::new();
    payload.extend_from_slice(&transaction_id.to_be_bytes());
    payload.extend_from_slice(&[0x01, 0x00]); // flags: RD
    payload.extend_from_slice(&[0, 1, 0, 0, 0, 0, 0, 0]); // counts
    for label in query_name.split('.') {
        payload.push(label.len() as u8);
        payload.extend_from_slice(label.as_bytes());
    }
    payload.push(0);
    payload.extend_from_slice(&[0, 1, 0, 1]); // type A, class IN
    payload
}

/// DNS response payload with one A answer. The question header is patched in
/// place (ancount at offset 6) so the question section stays intact.
fn dns_response(transaction_id: u16, query_name: &str, answer: [u8; 4]) -> Vec<u8> {
    let mut payload = dns_query(transaction_id, query_name);
    payload[2] = 0x81; // QR=1, RD=1
    payload[3] = 0x80; // RA=1, rcode 0
    payload[6] = 0;
    payload[7] = 1; // ancount=1
    payload.extend_from_slice(&[0xc0, 0x0c]); // name pointer
    payload.extend_from_slice(&[0, 1, 0, 1]); // type A, class IN
    payload.extend_from_slice(&300u32.to_be_bytes());
    payload.extend_from_slice(&[0, 4]);
    payload.extend_from_slice(&answer);
    payload
}

/// Encode a scenario into ordered (timestamp, frame) pairs.
fn scenario_packets(scenario: &Scenario) -> Vec<(f64, Vec<u8>)> {
    let (conn, dns, ssl) = generate(scenario);
    let mut packets: Vec<(f64, Vec<u8>)> = Vec::new();

    for (index, line) in conn.iter().enumerate() {
        let value: serde_json::Value = match serde_json::from_str(line) {
            Ok(value) => value,
            Err(_) => continue, // injected failure lines are not packets
        };
        let ts = value
            .get("ts")
            .and_then(|field| field.as_f64())
            .unwrap_or(0.0);
        let origin = value
            .get("id.orig_h")
            .and_then(|field| field.as_str())
            .unwrap_or("192.0.2.10");
        let origin_port = value
            .get("id.orig_p")
            .and_then(|field| field.as_u64())
            .unwrap_or(0) as u16;
        let responder = value
            .get("id.resp_h")
            .and_then(|field| field.as_str())
            .unwrap_or("198.51.100.20");
        let responder_port = value
            .get("id.resp_p")
            .and_then(|field| field.as_u64())
            .unwrap_or(0) as u16;
        let src = ipv4_bytes(origin);
        let dst = ipv4_bytes(responder);
        let base_seq = 1000 + index as u32;
        let record_uid = value
            .get("uid")
            .and_then(|field| field.as_str())
            .unwrap_or_default();
        let is_ssl = ssl.iter().any(|tls_line| {
            serde_json::from_str::<serde_json::Value>(tls_line)
                .ok()
                .and_then(|tls| {
                    tls.get("uid")
                        .and_then(|uid| uid.as_str())
                        .map(|uid| uid == record_uid)
                })
                .unwrap_or(false)
        });
        // Handshake
        packets.push((
            ts,
            frame(&Packet::Tcp {
                ts,
                src,
                dst,
                sport: origin_port,
                dport: responder_port,
                seq: base_seq,
                ack: 0,
                flags: TCP_SYN,
                payload: Vec::new(),
            }),
        ));
        packets.push((
            ts + 0.01,
            frame(&Packet::Tcp {
                ts: ts + 0.01,
                src: dst,
                dst: src,
                sport: responder_port,
                dport: origin_port,
                seq: base_seq + 1,
                ack: base_seq + 1,
                flags: TCP_SYN | TCP_ACK,
                payload: Vec::new(),
            }),
        ));
        packets.push((
            ts + 0.02,
            frame(&Packet::Tcp {
                ts: ts + 0.02,
                src,
                dst,
                sport: origin_port,
                dport: responder_port,
                seq: base_seq + 1,
                ack: base_seq + 2,
                flags: TCP_ACK,
                payload: Vec::new(),
            }),
        ));
        if is_ssl {
            // ClientHello with SNI (enough for Zeek ssl.log metadata).
            let hello = tls_client_hello("service.example.test");
            packets.push((
                ts + 0.03,
                frame(&Packet::Tcp {
                    ts: ts + 0.03,
                    src,
                    dst,
                    sport: origin_port,
                    dport: responder_port,
                    seq: base_seq + 1,
                    ack: base_seq + 2,
                    flags: TCP_PSH | TCP_ACK,
                    payload: hello,
                }),
            ));
        }
        // Teardown: both FINs.
        packets.push((
            ts + 1.2,
            frame(&Packet::Tcp {
                ts: ts + 1.2,
                src,
                dst,
                sport: origin_port,
                dport: responder_port,
                seq: base_seq + 2,
                ack: base_seq + 2,
                flags: TCP_FIN | TCP_ACK,
                payload: Vec::new(),
            }),
        ));
        packets.push((
            ts + 1.3,
            frame(&Packet::Tcp {
                ts: ts + 1.3,
                src: dst,
                dst: src,
                sport: responder_port,
                dport: origin_port,
                seq: base_seq + 2,
                ack: base_seq + 3,
                flags: TCP_FIN | TCP_ACK,
                payload: Vec::new(),
            }),
        ));
    }

    for (index, line) in dns.iter().enumerate() {
        let value: serde_json::Value = match serde_json::from_str(line) {
            Ok(value) => value,
            Err(_) => continue,
        };
        let ts = value
            .get("ts")
            .and_then(|field| field.as_f64())
            .unwrap_or(0.0);
        let client = ipv4_bytes(
            value
                .get("id.orig_h")
                .and_then(|field| field.as_str())
                .unwrap_or("192.0.2.10"),
        );
        let resolver = ipv4_bytes(
            value
                .get("id.resp_h")
                .and_then(|field| field.as_str())
                .unwrap_or("192.0.2.53"),
        );
        let query_name = value
            .get("query")
            .and_then(|field| field.as_str())
            .unwrap_or("host.example.test")
            .to_owned();
        let rcode = value
            .get("rcode_name")
            .and_then(|field| field.as_str())
            .unwrap_or("NOERROR");
        let transaction_id = 0x1000 + index as u16;
        packets.push((
            ts,
            frame(&Packet::Udp {
                ts,
                src: client,
                dst: resolver,
                sport: 53000,
                dport: 53,
                payload: dns_query(transaction_id, &query_name),
            }),
        ));
        let answer = if rcode == "NXDOMAIN" {
            // NXDOMAIN response: flags rcode 3, no answers.
            let mut payload = dns_query(transaction_id, &query_name);
            payload[2] = 0x81;
            payload[3] = 0x83;
            payload[7] = 0; // ancount 0 (bytes 6-7); [6]=0 already
            packets.push((
                ts + 0.01,
                frame(&Packet::Udp {
                    ts: ts + 0.01,
                    src: resolver,
                    dst: client,
                    sport: 53,
                    dport: 53000,
                    payload,
                }),
            ));
            continue;
        } else {
            [198, 51, 100, 20]
        };
        packets.push((
            ts + 0.01,
            frame(&Packet::Udp {
                ts: ts + 0.01,
                src: resolver,
                dst: client,
                sport: 53,
                dport: 53000,
                payload: dns_response(transaction_id, &query_name, answer),
            }),
        ));
    }

    packets.sort_by(|left, right| {
        left.0
            .partial_cmp(&right.0)
            .unwrap_or(std::cmp::Ordering::Equal)
    });
    packets
}

/// Minimal TLS 1.2/1.3 ClientHello with SNI extension.
fn tls_client_hello(server_name: &str) -> Vec<u8> {
    let mut body = Vec::new();
    body.extend_from_slice(&[0x03, 0x03]); // client version TLS 1.2
    body.extend_from_slice(&[0u8; 32]); // random
    body.push(0); // session id length
    body.extend_from_slice(&[0x13, 0x01, 0x13, 0x02]); // cipher suites
    body.push(1);
    body.push(0); // compression: null
                  // Extensions
    let mut extensions = Vec::new();
    // server_name
    let mut sni = Vec::new();
    sni.extend_from_slice(&((server_name.len() as u16 + 3).to_be_bytes()));
    sni.push(0);
    sni.extend_from_slice(&(server_name.len() as u16).to_be_bytes());
    sni.extend_from_slice(server_name.as_bytes());
    extensions.extend_from_slice(&[0x00, 0x00]);
    extensions.extend_from_slice(&(sni.len() as u16).to_be_bytes());
    extensions.extend_from_slice(&sni);
    body.extend_from_slice(&(extensions.len() as u16).to_be_bytes());
    body.extend_from_slice(&extensions);

    let mut handshake = Vec::new();
    handshake.push(0x01); // ClientHello
    handshake.extend_from_slice(&(body.len() as u32).to_be_bytes()[1..]);
    handshake.extend_from_slice(&body);

    let mut record = Vec::new();
    record.push(0x16); // handshake
    record.extend_from_slice(&[0x03, 0x01]);
    record.extend_from_slice(&(handshake.len() as u16).to_be_bytes());
    record.extend_from_slice(&handshake);
    record
}

/// Serialize packets into a libpcap file (little-endian, microsecond).
pub fn write_pcap(path: &std::path::Path, scenario: &Scenario) -> std::io::Result<usize> {
    let packets = scenario_packets(scenario);
    let mut file = std::fs::File::create(path)?;
    // Global header
    file.write_all(&0xa1b2c3d4u32.to_le_bytes())?;
    file.write_all(&2u16.to_le_bytes())?;
    file.write_all(&4u16.to_le_bytes())?;
    file.write_all(&0i32.to_le_bytes())?;
    file.write_all(&0u32.to_le_bytes())?;
    file.write_all(&262_144u32.to_le_bytes())?;
    file.write_all(&1u32.to_le_bytes())?; // Ethernet

    for (ts, frame) in &packets {
        let seconds = ts.trunc() as u32;
        let micros = ((ts.fract()) * 1_000_000.0).round() as u32;
        file.write_all(&seconds.to_le_bytes())?;
        file.write_all(&micros.to_le_bytes())?;
        file.write_all(&(frame.len() as u32).to_le_bytes())?;
        file.write_all(&(frame.len() as u32).to_le_bytes())?;
        file.write_all(frame)?;
    }
    file.flush()?;
    file.sync_all()?;
    Ok(packets.len())
}

use std::io::Write;

#[cfg(test)]
mod tests {
    use super::*;
    use crate::fixturegen::{parse_scenario, FlowSpec};

    #[test]
    fn pcap_is_deterministic_bytes() {
        let scenario = Scenario {
            start_epoch: 1_768_472_430.0,
            flows: vec![FlowSpec {
                source: "192.0.2.10".to_owned(),
                destination: "198.51.100.20".to_owned(),
                destination_port: 443,
                count: 3,
                interval_seconds: 30.0,
                jitter_seconds: None,
                emit_ssl: Some(true),
            }],
            dns: Vec::new(),
            nxdomain_ratio: None,
            inject: None,
        };
        let dir = std::env::temp_dir().join(format!("insideer-pcap-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let a = dir.join("a.pcap");
        let b = dir.join("b.pcap");
        let count_a = write_pcap(&a, &scenario).unwrap();
        let count_b = write_pcap(&b, &scenario).unwrap();
        assert_eq!(count_a, count_b);
        assert_eq!(
            std::fs::read(&a).unwrap(),
            std::fs::read(&b).unwrap(),
            "two writes must be byte-identical"
        );
        // Sanity: starts with pcap magic and has plausible size.
        let bytes = std::fs::read(&a).unwrap();
        assert_eq!(&bytes[0..4], &[0xd4, 0xc3, 0xb2, 0xa1]);
        std::fs::remove_dir_all(&dir).ok();
    }

    #[test]
    fn dns_packets_carry_query_and_response() {
        let scenario = parse_scenario(
            "start_epoch: 1768472430.0\ndns:\n  - client: 192.0.2.10\n    count: 2\n    interval_seconds: 1.0\n",
        )
        .unwrap();
        let dir = std::env::temp_dir().join(format!("insideer-pcap-dns-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let path = dir.join("dns.pcap");
        let count = write_pcap(&path, &scenario).unwrap();
        assert!(count >= 4, "2 queries + 2 responses expected, got {count}");
        std::fs::remove_dir_all(&dir).ok();
    }
}
