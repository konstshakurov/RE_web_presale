# Pre.Dev-90b: склейка пар эталон|стенд в один кадр (System.Drawing)
Add-Type -AssemblyName System.Drawing
$dir = "qa/predev90b_crops"
foreach ($t in "light_1280","light_1920","dark_1280","dark_1920") {
  $a = [System.Drawing.Image]::FromFile("$dir/eth_$t.png")
  $b = [System.Drawing.Image]::FromFile("$dir/stand_$t.png")
  $gap = 24
  $h = [Math]::Max($a.Height, $b.Height)
  $bmp = New-Object System.Drawing.Bitmap ($a.Width + $gap + $b.Width), $h
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.Clear([System.Drawing.Color]::White)
  $g.DrawImage($a, 0, 0)
  $g.DrawImage($b, $a.Width + $gap, 0)
  $g.Save()
  $bmp.Save("$dir/sbs_$t.png", [System.Drawing.Imaging.ImageFormat]::Png)
  $g.Dispose(); $bmp.Dispose(); $a.Dispose(); $b.Dispose()
  "sbs_$t.png"
}
