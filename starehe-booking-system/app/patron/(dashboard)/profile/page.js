'use client';

import { useEffect, useState, useRef } from 'react';
import Image from 'next/image';
import { useRouter } from 'next/navigation';
import notify from '@/lib/notify';
import { LuUserRound, LuCamera, LuLock } from 'react-icons/lu';
import Card from '@/components/ui/Card';
import Input from '@/components/ui/Input';
import PasswordInput from '@/components/ui/PasswordInput';
import PasswordStrength from '@/components/auth/PasswordStrength';
import { passwordProblem } from '@/utils/passwordPolicy';
import { realPatronName } from '@/utils/patronName';
import Button from '@/components/ui/Button';
import { createClient } from '@/lib/supabase/client';
import BrandLoader from '@/components/brand/BrandLoader';

export default function ProfilePage() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [changingPassword, setChangingPassword] = useState(false);
  const fileInputRef = useRef(null);

  const [userId, setUserId] = useState(null);
  const [email, setEmail] = useState('');
  const [clubName, setClubName] = useState('');
  const [patronName, setPatronName] = useState('');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [detailErrors, setDetailErrors] = useState({});
  const [avatarUrl, setAvatarUrl] = useState(null);

  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  useEffect(() => {
    load();
  }, []);

  async function load() {
    setLoading(true);
    const supabase = createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      setLoading(false);
      return;
    }

    setUserId(user.id);
    setEmail(user.email);

    const { data: profile } = await supabase.from('users').select('*').eq('id', user.id).single();
    const { data: patron } = await supabase.from('club_patrons').select('*').eq('id', user.id).single();

    if (profile) {
      setClubName(profile.club_name || patron?.club_name || '');
      setAvatarUrl(profile.avatar_url || null);
    }
    setPatronName(
      realPatronName({ patronName: patron?.patron_name, fullName: profile?.full_name, clubName: profile?.club_name }) || ''
    );
    setPhoneNumber(patron?.phone_number || profile?.phone || '');

    setLoading(false);
  }

  async function saveDetails() {
    const name = patronName.trim().replace(/\s+/g, ' ');
    const club = clubName.trim();
    const errors = {};
    if (club.length < 2) errors.clubName = 'Enter the club name.';
    if (name.length < 3 || name.split(' ').length < 2) errors.patronName = 'Enter your first and last name.';
    else if (name.length > 80) errors.patronName = 'Name is too long.';
    setDetailErrors(errors);
    if (Object.keys(errors).length) return;

    setSaving(true);
    const supabase = createClient();

    try {
      const { error: usersError } = await supabase
        .from('users')
        .update({ club_name: club, full_name: name })
        .eq('id', userId);
      if (usersError) throw usersError;

      // upsert: older accounts may not have a club_patrons row yet
      const { error: patronError } = await supabase
        .from('club_patrons')
        .upsert({ id: userId, club_name: club, patron_name: name, phone_number: phoneNumber.trim() || null });
      if (patronError) throw patronError;

      setPatronName(name);
      setClubName(club);
      notify.success('Profile saved');
      router.refresh(); // sidebar shows the new name
    } catch (err) {
      console.error(err);
      notify.error("Couldn't save your details", 'Please try again.');
    } finally {
      setSaving(false);
    }
  }

  async function handleAvatarChange(e) {
    const file = e.target.files?.[0];
    if (!file) return;

    setUploadingAvatar(true);
    const supabase = createClient();

    try {
      const ext = file.name.split('.').pop();
      const path = `${userId}/avatar.${ext}`;

      const { data, error: uploadError } = await supabase.storage
  .from('avatars')
  .upload(path, file, {
    upsert: true,
    contentType: file.type,
  });

console.log(data);
console.log(uploadError);

if (uploadError) throw uploadError;

      const { data: publicUrlData } = supabase.storage.from('avatars').getPublicUrl(path);
      const url = `${publicUrlData.publicUrl}?t=${Date.now()}`; // cache-bust so the new image shows immediately

      const { error: updateError } = await supabase.from('users').update({ avatar_url: url }).eq('id', userId);
      if (updateError) throw updateError;

      setAvatarUrl(url);
      notify.success('Photo updated');
    } catch (err) {
      console.error(err);
      notify.error("Couldn't upload the photo", 'Use a JPG or PNG image of a few MB at most.');
    } finally {
      setUploadingAvatar(false);
    }
  }

  async function changePassword() {
    const problem = passwordProblem(newPassword, { email, name: patronName, clubName });
    if (problem) {
      notify.warning('Choose a stronger password', problem);
      return;
    }
    if (newPassword !== confirmPassword) {
      notify.warning("Passwords don't match", 'Type the same new password in both boxes.');
      return;
    }

    setChangingPassword(true);
    const supabase = createClient();

    try {
      const { error } = await supabase.auth.updateUser({ password: newPassword });
      if (error) throw error;
      notify.success('Password changed', 'Use it the next time you sign in.');
      setNewPassword('');
      setConfirmPassword('');
    } catch (err) {
      console.error(err);
      notify.error("Couldn't change your password", err.message || 'Please try again.');
    } finally {
      setChangingPassword(false);
    }
  }

  if (loading) return <BrandLoader variant="page" />;

  return (
    <div className="max-w-xl">
      <div className="mb-6 flex items-center gap-2.5">
        <LuUserRound className="h-5 w-5 text-navy-600" />
        <div>
          <h1 className="font-display text-2xl font-semibold text-ink">Profile</h1>
          <p className="text-sm text-ink-muted">Update your club details and account settings.</p>
        </div>
      </div>

      <Card className="mb-5 flex items-center gap-4">
        <div className="relative h-16 w-16 shrink-0 overflow-hidden rounded-full bg-navy-50">
          {avatarUrl ? (
            <Image src={avatarUrl} alt="Profile picture" fill sizes="64px" className="object-cover" />
          ) : (
            <div className="flex h-full w-full items-center justify-center text-navy-400">
              <LuUserRound className="h-7 w-7" />
            </div>
          )}
        </div>
        <div>
          <input ref={fileInputRef} type="file" accept="image/*" className="hidden" onChange={handleAvatarChange} />
          <Button
            variant="secondary"
            icon={LuCamera}
            loading={uploadingAvatar}
            onClick={() => fileInputRef.current?.click()}
          >
            Change Photo
          </Button>
          <p className="mt-1.5 text-xs text-ink-faint">JPG or PNG, up to a few MB.</p>
        </div>
      </Card>

      <Card className="mb-5 space-y-5">
        <Input
          id="patronName"
          label="Your full name (patron in charge)"
          placeholder="e.g. Jane Wanjiru Mwangi"
          value={patronName}
          error={detailErrors.patronName}
          hint="Shown to approvers and the Director, and filled in as Teacher in Charge on new master lists."
          onChange={(e) => setPatronName(e.target.value)}
        />
        <Input id="clubName" label="Club Name" value={clubName} error={detailErrors.clubName} onChange={(e) => setClubName(e.target.value)} />
        <Input id="phoneNumber" label="Phone Number" value={phoneNumber} onChange={(e) => setPhoneNumber(e.target.value)} />
        <Input id="email" label="Email" value={email} disabled hint="Contact the office to change your registered email." />

        <Button loading={saving} onClick={saveDetails}>
          Update Details
        </Button>
      </Card>

      <Card className="space-y-5">
        <div className="flex items-center gap-2">
          <LuLock className="h-4 w-4 text-navy-600" />
          <h2 className="text-sm font-semibold text-ink">Change Password</h2>
        </div>
        <div>
          <PasswordInput
            id="newPassword"
            label="New Password"
            placeholder="Password"
            autoComplete="new-password"
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
          />
          <PasswordStrength password={newPassword} context={{ email, name: patronName, clubName }} />
        </div>
        <PasswordInput
          id="confirmPassword"
          label="Confirm New Password"
          placeholder="Confirm password"
          autoComplete="new-password"
          value={confirmPassword}
          onChange={(e) => setConfirmPassword(e.target.value)}
        />
        <Button loading={changingPassword} onClick={changePassword}>
          Update Password
        </Button>
      </Card>
    </div>
  );
}