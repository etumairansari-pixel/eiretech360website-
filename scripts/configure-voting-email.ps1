# Uses the existing Supabase CLI login without printing or saving its token.
param([switch]$InspectOnly)
$ErrorActionPreference = 'Stop'
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class SupabaseCliCredential {
  [DllImport("advapi32.dll", EntryPoint="CredReadW", CharSet=CharSet.Unicode, SetLastError=true)]
  static extern bool Read(string target, int type, int flags, out IntPtr credential);
  [DllImport("advapi32.dll")] static extern void CredFree(IntPtr credential);
  [StructLayout(LayoutKind.Sequential, CharSet=CharSet.Unicode)]
  struct Credential {
    public uint Flags, Type;
    public string TargetName, Comment;
    public System.Runtime.InteropServices.ComTypes.FILETIME LastWritten;
    public uint BlobSize;
    public IntPtr Blob;
    public uint Persist, AttributeCount;
    public IntPtr Attributes;
    public string TargetAlias, UserName;
  }
  public static string Get() {
    IntPtr pointer;
    if (!Read("Supabase CLI:supabase", 1, 0, out pointer)) throw new Exception("Run npx supabase login first.");
    try {
      var credential = (Credential)Marshal.PtrToStructure(pointer, typeof(Credential));
      var bytes = new byte[credential.BlobSize];
      Marshal.Copy(credential.Blob, bytes, 0, bytes.Length);
      return System.Text.Encoding.UTF8.GetString(bytes).TrimEnd('\0');
    } finally { CredFree(pointer); }
  }
}
'@
$token = if ($env:SUPABASE_ACCESS_TOKEN) { $env:SUPABASE_ACCESS_TOKEN } else { [SupabaseCliCredential]::Get() }
$headers = @{ Authorization = "Bearer $token" }
$endpoint = 'https://api.supabase.com/v1/projects/ovmwpsuwauoowalfwzlf/config/auth'
$before = Invoke-RestMethod -Uri $endpoint -Headers $headers
if ($InspectOnly) {
  Write-Output ("Auth limits: emails/hour={0}, OTP requests/hour/IP={1}, resendIntervalSeconds={2}, otpLength={3}" -f $before.rate_limit_email_sent, $before.rate_limit_otp, $before.smtp_max_frequency, $before.mailer_otp_length)
  return
}
Write-Output ("Before: signupHasCode={0}, magicLinkHasCode={1}, otpLength={2}" -f ($before.mailer_templates_confirmation_content -match '\.Token\s*\}\}'), ($before.mailer_templates_magic_link_content -match '\.Token\s*\}\}'), $before.mailer_otp_length)
$template = [string](Get-Content -Raw -LiteralPath (Join-Path $PSScriptRoot '../supabase/templates/voting-otp.html'))
# Patch only the OTP length and the two relevant templates; preserve SMTP and all other auth settings.
$body = @{
  mailer_otp_length = 6
  mailer_subjects_confirmation = 'Your EireTech360 voting code'
  mailer_subjects_magic_link = 'Your EireTech360 voting code'
  mailer_templates_confirmation_content = $template
  mailer_templates_magic_link_content = $template
} | ConvertTo-Json
$null = Invoke-RestMethod -Uri $endpoint -Method Patch -Headers $headers -ContentType 'application/json' -Body $body
$after = Invoke-RestMethod -Uri $endpoint -Headers $headers
if ($after.mailer_templates_confirmation_content -ne $template -or $after.mailer_templates_magic_link_content -ne $template -or $after.mailer_otp_length -ne 6) {
  throw 'Remote OTP configuration verification failed.'
}
Write-Output 'Verified: signup and returning-user emails contain only the OTP; length is 6.'
