const link = 'font-bold text-leaf-deep underline underline-offset-2'

// A phone trusts the game's HTTPS address once it has this laptop's certificate authority. The phone must not fetch
// it over the network before it trusts anything, since it could not tell a swapped one apart: the laptop alone hands
// it out, it travels by AirDrop, Nearby Share or a cable, and the fingerprint is compared before trust is turned on.
export function CertificateSteps({ fingerprint }: { fingerprint: string }) {
  return (
    <details className="grid gap-2 text-sm">
      <summary className="cursor-pointer font-bold text-ink">First time on a phone</summary>
      <ol className="grid list-decimal gap-2 pt-2 pl-5 text-ink-soft">
        <li>
          Download the{' '}
          <a className={link} href="/api/pairing/ca.mobileconfig" download>
            iPhone or iPad profile
          </a>{' '}
          or the{' '}
          <a className={link} href="/api/pairing/ca.crt" download>
            Android certificate
          </a>{' '}
          here, and send it to the phone by AirDrop, Nearby Share or a cable.
        </li>
        <li>
          Install it. iPhone: Settings, Profile Downloaded, Install. Android: Settings, search "CA certificate", Install
          a certificate, CA certificate.
        </li>
        <li>
          Before trusting it, check that the SHA-256 fingerprint the phone shows for Garden Game local CA (iPhone:
          General, VPN and Device Management, the profile, More Details) is exactly:
          <span className="mt-1 block font-mono text-xs break-all text-ink">{fingerprint}</span>
          If it differs, remove it and stop.
        </li>
        <li>iPhone only: General, About, Certificate Trust Settings, turn on Garden Game local CA.</li>
        <li>Tap Pair a phone here, then scan the QR code: the address opens as secure and the phone pairs.</li>
      </ol>
      <p className="text-xs text-ink-soft">
        The certificate is limited to .local names and private addresses on phones that honour its limits, as current
        iPhones and Android phones do.
      </p>
    </details>
  )
}
