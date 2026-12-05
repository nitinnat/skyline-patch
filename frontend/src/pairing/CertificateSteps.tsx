const link = 'font-bold text-leaf-deep underline underline-offset-2'

// Phones trust the game's HTTPS address once this laptop's own certificate authority is installed. It can only
// vouch for .local names and private addresses, so it cannot be used to impersonate other sites.
export function CertificateSteps({ fingerprint }: { fingerprint?: string }) {
  return (
    <details className="group grid gap-2 text-sm">
      <summary className="cursor-pointer font-bold text-ink">First time on this phone</summary>
      <div className="grid gap-2 pt-2 text-ink-soft">
        <p>
          <span className="font-bold text-ink">iPhone or iPad:</span>{' '}
          <a className={link} href="/api/pairing/ca.mobileconfig" download>
            download the profile
          </a>{' '}
          (or AirDrop it from this laptop). In Settings, tap Profile Downloaded, then Install. Then go to General,
          About, Certificate Trust Settings and turn on Garden Game local CA.
        </p>
        <p>
          <span className="font-bold text-ink">Android:</span>{' '}
          <a className={link} href="/api/pairing/ca.crt" download>
            download the certificate
          </a>
          . In Settings, search for "CA certificate", choose Install a certificate, then CA certificate, and pick the
          file.
        </p>
        <p>Then open the address again: it now shows as secure, and you can enter the code.</p>
        {fingerprint && (
          <p className="text-xs break-all">
            Certificate fingerprint (SHA-256): <span className="font-mono">{fingerprint}</span>
          </p>
        )}
      </div>
    </details>
  )
}
