import os from 'node:os';

export interface LanAddress {
  address: string;
  iface: string;
  score: number;
}

const VIRTUAL = /(vethernet|wsl|virtualbox|vmware|hyper-v|docker|tailscale|zerotier|vpn|loopback|bluetooth|utun|tun|tap)/i;

/**
 * Sucht die IPv4-Adressen im lokalen Netz. Die wahrscheinlichste (WLAN/Ethernet,
 * 192.168.x.x) steht vorne; virtuelle Adapter (WSL, VPN, VirtualBox …) hinten.
 */
export function lanAddresses(): LanAddress[] {
  const out: LanAddress[] = [];
  for (const [iface, infos] of Object.entries(os.networkInterfaces())) {
    for (const info of infos ?? []) {
      if (info.family !== 'IPv4' || info.internal) continue;
      const a = info.address;
      if (a.startsWith('169.254.')) continue; // keine echte Adresse
      let score = 0;
      if (a.startsWith('192.168.')) score += 30;
      else if (a.startsWith('10.')) score += 20;
      else if (/^172\.(1[6-9]|2\d|3[01])\./.test(a)) score += 10;
      if (/wi-?fi|wlan|wireless/i.test(iface)) score += 15;
      if (/ethernet|^en|^eth/i.test(iface)) score += 8;
      if (VIRTUAL.test(iface)) score -= 50;
      out.push({ address: a, iface, score });
    }
  }
  return out.sort((x, y) => y.score - x.score);
}
