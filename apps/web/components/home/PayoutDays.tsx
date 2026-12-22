/** The payout window on a month grid, and the receipt a creator gets. Pure markup; the coin drop and the
 *  receipt steps play once when the block comes into view (see Motion and home.css). */
const NOTE: Record<number, string> = { 24: 'Request', 25: 'Paid', 26: 'Verified' };

export function PayoutDays() {
  const days = Array.from({ length: 31 }, (_, i) => i + 1);
  return (
    <div className="pd rv">
      <div className="pd-cal" aria-label="Each month: payout requests open on the 24th, money is paid on the 25th, claims are verified on the 26th">
        <div className="pd-cal-h"><b>Every month</b><span><i className="w" />Payout window<i className="v" />Verification</span></div>
        <ol>
          {days.map((d) => (
            <li key={d} className={d === 24 || d === 25 ? 'win' : d === 26 ? 'ver' : ''} aria-hidden={!NOTE[d]}>
              <b>{d}</b>{NOTE[d] && <small>{NOTE[d]}</small>}{d === 25 && <i className="pd-coin" aria-hidden="true" />}
            </li>))}
        </ol>
      </div>
      <div className="pd-rc" aria-label="Example payout receipt: ₹860 sent by UPI on the 25th">
        <div className="pd-rc-h"><span className="c">₹</span><span><small>Payout</small><b>₹860</b></span><em>Paid</em></div>
        <ol className="pd-steps">
          <li><i>✓</i><span><b>Requested</b><small>24th, from your wallet</small></span></li>
          <li><i>✓</i><span><b>Approved</b><small>Checked by our team</small></span></li>
          <li><i>✓</i><span><b>Sent by UPI</b><small>25th · asha***@okhdfc</small></span></li>
        </ol>
        <div className="pd-utr"><span>Bank reference</span><b>UTR 4021 1234 5678</b></div>
      </div>
    </div>
  );
}
