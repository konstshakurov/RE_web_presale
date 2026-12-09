# Pre.Dev-90b: печатает сводный перебор dd-btn из qa/predev90b_full.json
$j = Get-Content qa/predev90b_full.json -Raw | ConvertFrom-Json
foreach ($k in $j.PSObject.Properties.Name) {
  "== $k"
  foreach ($d in $j.$k) {
    "  [{0}] ctx={1} btnW={2} pad={3} justify={4} gap={5} chevW={6} rightGap={7} textGap={8} chev={9} svg={10} natSel={11}" -f `
      $d.label, $d.ctx, $d.btnW, $d.padding, $d.justify, $d.gap, $d.chevW, $d.chevRightGap, $d.textToChevGap, $d.chevCount, $d.svgCount, $d.natSel
  }
}
