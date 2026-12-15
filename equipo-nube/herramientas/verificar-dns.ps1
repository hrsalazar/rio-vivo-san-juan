<#
Revisa que el sitio y el correo de riovivosanjuan.org sigan funcionando. Córrelo ANTES y DESPUÉS de cambiar los servidores de nombres
(Namecheap -> Cloudflare). No cambia nada: solo pregunta a internet.

  .\verificar-dns.ps1 -Guardar antes.json      # antes del cambio: guarda cómo se ve todo
  .\verificar-dns.ps1 -Comparar antes.json     # después del cambio: muestra qué cambió y qué falla

Qué revisa: la página (https), www, los registros del sitio en GitHub (A/AAAA), el correo (MX, SPF, autodiscover/autoconfig),
los servidores de nombres y si DNSSEC está encendido (un registro DS publicado). Pregunta a 1.1.1.1 y a 8.8.8.8.
Si DNSSEC sigue encendido en Namecheap cuando se cambian los servidores de nombres, el sitio Y el correo dejan de resolverse.
#>
param([string]$Guardar, [string]$Comparar, [string]$Dominio = "riovivosanjuan.org")

$resolvers = "1.1.1.1", "8.8.8.8"
$consultas = @(
  @{ n = $Dominio; t = "A" }, @{ n = $Dominio; t = "AAAA" }, @{ n = $Dominio; t = "MX" }, @{ n = $Dominio; t = "TXT" }, @{ n = $Dominio; t = "NS" },
  @{ n = $Dominio; t = "DS" }, @{ n = "www.$Dominio"; t = "CNAME" }, @{ n = "autodiscover.$Dominio"; t = "CNAME" }, @{ n = "autoconfig.$Dominio"; t = "CNAME" }
)

function Texto($r) {
  switch ($r.Type) {
    "A" { $r.IPAddress } "AAAA" { $r.IPAddress } "MX" { "$($r.Preference) $($r.NameExchange)" } "NS" { $r.NameHost }
    "CNAME" { $r.NameHost } "TXT" { ($r.Strings -join "") } "DS" { "tag=$($r.KeyTag) alg=$($r.Algorithm)" } default { "" }
  }
}

$foto = [ordered]@{}
foreach ($q in $consultas) {
  foreach ($s in $resolvers) {
    $clave = "$($q.n) $($q.t) @$s"
    try {
      $r = Resolve-DnsName -Name $q.n -Type $q.t -Server $s -DnsOnly -ErrorAction Stop | Where-Object { $_.Type -eq $q.t }
      $foto[$clave] = @($r | ForEach-Object { Texto $_ } | Sort-Object)
    } catch { $foto[$clave] = @("(sin respuesta: $($_.Exception.Message.Split("`n")[0]))") }
  }
}
foreach ($u in "https://$Dominio/", "https://www.$Dominio/") {
  try { $h = Invoke-WebRequest -Uri $u -UseBasicParsing -MaximumRedirection 3 -TimeoutSec 20; $foto["web $u"] = @("HTTP $($h.StatusCode)") }
  catch { $foto["web $u"] = @("FALLA: $($_.Exception.Message)") }
}
$foto["MX acepta conexión (puerto 25 de mx1.privateemail.com)"] = @(if ((Test-NetConnection -ComputerName "mx1.privateemail.com" -Port 25 -WarningAction SilentlyContinue).TcpTestSucceeded) { "sí" } else { "no (algunas redes bloquean el 25; no siempre es un problema)" })

$foto.GetEnumerator() | ForEach-Object { "{0,-62} {1}" -f $_.Key, ($_.Value -join " | ") }
if ($foto["$Dominio DS @1.1.1.1"].Count -gt 0 -and $foto["$Dominio DS @1.1.1.1"][0] -notlike "(sin respuesta*") {
  Write-Host "`nOJO: DNSSEC está encendido (hay registro DS). Si vas a cambiar los servidores de nombres, apágalo antes en Namecheap y espera 24 horas." -ForegroundColor Yellow
}
if ($Guardar) { $foto | ConvertTo-Json -Depth 4 | Set-Content -Encoding utf8 $Guardar; Write-Host "`nGuardado en $Guardar" }
if ($Comparar) {
  $antes = Get-Content -Raw $Comparar | ConvertFrom-Json
  Write-Host "`nComparación con $Comparar" -ForegroundColor Cyan
  $dif = 0
  foreach ($k in $foto.Keys) {
    if ($k -like "NS *" -or $k -like "*DS @*") { continue }  # estos SÍ cambian al mover los servidores de nombres
    $a = @($antes.$k) -join " | "; $d = @($foto[$k]) -join " | "
    if ($a -ne $d) { $dif++; Write-Host "CAMBIÓ  $k`n   antes:   $a`n   después: $d" -ForegroundColor Red }
  }
  if (-not $dif) { Write-Host "Todo igual que antes (menos los servidores de nombres, que sí debían cambiar)." -ForegroundColor Green }
  Write-Host "Falta lo que no se puede ver desde aquí: manda y recibe un correo de prueba."
}
