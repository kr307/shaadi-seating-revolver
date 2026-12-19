export default function RulesView({
  metrics,
  keepApartPairs,
  guestMap,
  guestToTable,
  onJumpToTable,
}) {
  const checks = [
    {
      rule: 'Elders & children kept away from cold draughts',
      detail: 'Guests with avoid_draught are never placed near gate or window zones',
      result: `${metrics?.draught_violations ?? 0} violations`,
      ok: (metrics?.draught_violations ?? 0) === 0,
    },
    {
      rule: 'Wheelchair accessibility slots',
      detail: 'Every wheelchair guest is seated at an accessible table within slot capacity',
      result: `${metrics?.wheelchair_violations ?? 0} violations`,
      ok: (metrics?.wheelchair_violations ?? 0) === 0,
    },
    {
      rule: 'Families kept together',
      detail: 'Keep-together family groups are seated at a single table',
      result: `${metrics?.split_families ?? 0} split`,
      ok: (metrics?.split_families ?? 0) === 0,
    },
    {
      rule: 'Keep-apart pairs separated',
      detail: 'Conflicting guests are placed at separate tables',
      result: `${metrics?.keep_apart_violations ?? 0} conflicts`,
      ok: (metrics?.keep_apart_violations ?? 0) === 0,
    },
  ];

  return (
    <div className="space-y-6">
      <section className="overflow-hidden rounded-t-[24px] rounded-b-[10px] border border-[#D8C6A8] bg-[#FFFDF9] shadow-[0_10px_28px_-16px_rgba(14,26,48,0.12)]">
        <div className="border-b border-[#EDE1CE] bg-[#FAF4E8]/75 px-5 py-3.5">
          <h2 className="font-serif text-base font-bold text-[#0E1A30]">Rule Compliance Checks</h2>
          <p className="text-xs text-[#6A5A46]">
            Live verification across all seated guests and venue constraints
          </p>
        </div>

        <table className="w-full text-left text-xs">
          <thead className="border-b border-[#EFE4D4] bg-[#FBF5EA] text-[#6B5344]">
            <tr>
              <th className="px-5 py-2.5 font-semibold">Rule</th>
              <th className="px-5 py-2.5 font-semibold">Details</th>
              <th className="px-5 py-2.5 text-right font-semibold">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#EFE4D4]">
            {checks.map((c) => (
              <tr key={c.rule}>
                <td className="px-5 py-3 font-semibold text-[#2A1810]">{c.rule}</td>
                <td className="px-5 py-3 text-[#6B5344]">{c.detail}</td>
                <td
                  className={`px-5 py-3 text-right font-semibold ${
                    c.ok ? 'text-[#15803D]' : 'text-[#9F1239]'
                  }`}
                >
                  {c.ok ? `Pass (${c.result})` : c.result}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section className="overflow-hidden rounded-t-[24px] rounded-b-[10px] border border-[#D8C6A8] bg-[#FFFDF9] shadow-[0_10px_28px_-16px_rgba(14,26,48,0.12)]">
        <div className="border-b border-[#EDE1CE] bg-[#FAF4E8]/75 px-5 py-3.5">
          <h2 className="font-serif text-base font-bold text-[#0E1A30]">
            Keep-Apart Pairs ({keepApartPairs.length})
          </h2>
          <p className="text-xs text-[#6A5A46]">
            Click any table link to inspect that guest on the seating plan
          </p>
        </div>

        <table className="w-full text-left text-xs">
          <thead className="border-b border-[#EFE4D4] bg-[#FBF5EA] text-[#6B5344]">
            <tr>
              <th className="px-5 py-2.5 font-semibold">Guest A</th>
              <th className="px-5 py-2.5 font-semibold">Guest B</th>
              <th className="px-5 py-2.5 font-semibold">Reason</th>
              <th className="px-5 py-2.5 text-right font-semibold">Result</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#EFE4D4]">
            {keepApartPairs.map((pair) => {
              const ga = guestMap.get(pair.guest_a);
              const gb = guestMap.get(pair.guest_b);
              const ta = guestToTable.get(pair.guest_a);
              const tb = guestToTable.get(pair.guest_b);
              const separated = Boolean(ta && tb && ta !== tb);

              return (
                <tr key={pair.rule_id}>
                  <td className="px-5 py-3">
                    <span className="font-semibold text-[#2A1810]">{ga?.name || pair.guest_a}</span>{' '}
                    {ta && (
                      <button
                        type="button"
                        onClick={() => onJumpToTable(ta)}
                        className="ml-1 font-semibold text-[#0F766E] hover:underline"
                      >
                        ({ta})
                      </button>
                    )}
                  </td>
                  <td className="px-5 py-3">
                    <span className="font-semibold text-[#2A1810]">{gb?.name || pair.guest_b}</span>{' '}
                    {tb && (
                      <button
                        type="button"
                        onClick={() => onJumpToTable(tb)}
                        className="ml-1 font-semibold text-[#0F766E] hover:underline"
                      >
                        ({tb})
                      </button>
                    )}
                  </td>
                  <td className="px-5 py-3 text-[#6B5344]">{pair.reason}</td>
                  <td
                    className={`px-5 py-3 text-right font-semibold ${
                      separated ? 'text-[#15803D]' : 'text-[#9F1239]'
                    }`}
                  >
                    {separated ? 'Separated' : 'Same table'}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </section>
    </div>
  );
}
