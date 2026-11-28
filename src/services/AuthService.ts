import { User } from '../types';

const USER_STORAGE_KEY = 'ffdigital_auth_user_v1';
const PREVIOUS_STORAGE_KEY = 'freefireshop_auth_user_v1';
const LEGACY_STORAGE_KEY = 'ff_auth_user_v1';

export interface RegisterPayload {
  mobile: string;
  email: string;
  password: string;
  confirmPassword: string;
  name?: string;
}

export interface ResetPasswordPayload {
  email: string;
  mobile: string;
  newPassword: string;
  confirmNewPassword: string;
}

type AuthListener = (user: User | null) => void;

class AuthServiceImpl {
  private currentUser: User | null = null;
  private listeners: Set<AuthListener> = new Set();
  private isInitialized = false;

  constructor() {
    let cachedUser = localStorage.getItem(USER_STORAGE_KEY);
    if (!cachedUser) {
      cachedUser = localStorage.getItem(PREVIOUS_STORAGE_KEY) || localStorage.getItem(LEGACY_STORAGE_KEY);
      if (cachedUser) {
        localStorage.setItem(USER_STORAGE_KEY, cachedUser);
      }
    }
    if (cachedUser) {
      try {
        this.currentUser = JSON.parse(cachedUser);
      } catch {
        this.currentUser = null;
      }
    }
    // Verify session in background via cookie session
    this.verifySession();
  }

  public subscribe(listener: AuthListener): () => void {
    this.listeners.add(listener);
    listener(this.currentUser);
    return () => this.listeners.delete(listener);
  }

  private notify() {
    this.listeners.forEach((l) => l(this.currentUser));
  }

  public getCurrentUser(): User | null {
    return this.currentUser;
  }

  public isAuthenticated(): boolean {
    return this.currentUser !== null;
  }

  /**
   * Verify session cookie with backend API
   */
  public async verifySession(): Promise<User | null> {
    try {
      const res = await fetch('/api/auth/me', {
        credentials: 'include',
      });

      if (res.ok) {
        const data = await res.json();
        if (data.success && data.user) {
          const mergedUser: User = {
            ...data.user,
            hasPurchased: Boolean(this.currentUser?.hasPurchased || data.user.hasPurchased),
          };
          this.currentUser = mergedUser;
          localStorage.setItem(USER_STORAGE_KEY, JSON.stringify(mergedUser));
          this.isInitialized = true;
          this.notify();
          return this.currentUser;
        }
      }

      // Only wipe local state automatically if it was a privileged admin session.
      // Passwordless customer profiles stay persisted in browser storage.
      if (this.currentUser?.role === 'admin') {
        this.signOutLocal();
        return null;
      }

      this.isInitialized = true;
      this.notify();
      return this.currentUser;
    } catch {
      this.isInitialized = true;
      this.notify();
      return this.currentUser;
    }
  }

  /**
   * Create or update a passwordless guest customer session for direct checkout
   */
  public async ensureGuestSession(payload: {
    name: string;
    email: string;
    mobile: string;
  }): Promise<{ success: boolean; user?: User; message?: string }> {
    try {
      const res = await fetch('/api/auth/guest-checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify(payload),
      });

      const data = await res.json();
      if (!res.ok || !data.success || !data.user) {
        return {
          success: false,
          message: data.message || 'Could not validate your details for checkout.',
        };
      }

      const mergedUser: User = {
        ...data.user,
        hasPurchased: Boolean(this.currentUser?.hasPurchased || data.user.hasPurchased),
      };
      this.currentUser = mergedUser;
      localStorage.setItem(USER_STORAGE_KEY, JSON.stringify(mergedUser));
      this.notify();
      return {
        success: true,
        user: mergedUser,
        message: data.message,
      };
    } catch {
      return {
        success: false,
        message: 'Network error preparing checkout. Please try again.',
      };
    }
  }

  /**
   * Mark browser-stored customer profile as purchased to unlock local dashboard
   */
  public markCustomerPurchased(patch?: Partial<User>): void {
    if (!this.currentUser && !patch) return;
    const base: User = this.currentUser || {
      id: patch?.id || `guest_${Date.now()}`,
      name: patch?.name || 'Customer',
      email: patch?.email || '',
      mobile: patch?.mobile || '',
      role: 'customer',
      isGuest: true,
      createdAt: new Date().toISOString(),
    };
    const updated: User = {
      ...base,
      ...patch,
      hasPurchased: true,
    };
    this.currentUser = updated;
    localStorage.setItem(USER_STORAGE_KEY, JSON.stringify(updated));
    this.notify();
  }

  /**
   * Register a new user via backend API
   */
  public async register(
    payload: RegisterPayload
  ): Promise<{ success: boolean; user?: User; message?: string }> {
    try {
      const res = await fetch('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify(payload),
      });

      const data = await res.json();

      if (!res.ok || !data.success) {
        return {
          success: false,
          message: data.message || 'Registration failed. Please check your information.',
        };
      }

      this.currentUser = data.user;
      if (this.currentUser) {
        localStorage.setItem(USER_STORAGE_KEY, JSON.stringify(this.currentUser));
      }

      this.notify();
      return {
        success: true,
        user: this.currentUser || undefined,
        message: data.message,
      };
    } catch (err: any) {
      console.error('Register API Error:', err);
      return { success: false, message: 'Network error during registration. Please try again.' };
    }
  }

  /**
   * Login via backend API with email or username (used for admin access)
   */
  public async signIn(
    identifier: string,
    password: string
  ): Promise<{ success: boolean; user?: User; message?: string }> {
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ identifier, password }),
      });

      const data = await res.json();

      if (!res.ok || !data.success) {
        return {
          success: false,
          message: data.message || 'Invalid username/email or password.',
        };
      }

      this.currentUser = data.user;
      if (this.currentUser) {
        localStorage.setItem(USER_STORAGE_KEY, JSON.stringify(this.currentUser));
      }

      this.notify();
      return {
        success: true,
        user: this.currentUser || undefined,
      };
    } catch (err) {
      console.error('Login API Error:', err);
      return { success: false, message: 'Invalid username/email or password.' };
    }
  }

  /** Reset password with the registered email and mobile number. */
  public async resetPasswordWithEmailAndMobile(
    payload: ResetPasswordPayload
  ): Promise<{ success: boolean; message: string }> {
    try {
      const res = await fetch('/api/auth/forgot-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify(payload),
      });

      const data = await res.json();

      if (!res.ok || !data.success) {
        return {
          success: false,
          message: data.message || 'The email and mobile number could not be verified.',
        };
      }

      return {
        success: true,
        message: data.message || 'Password reset successfully.',
      };
    } catch (err) {
      return {
        success: false,
        message: 'The email and mobile number could not be verified.',
      };
    }
  }

  /**
   * Update Profile (updates server session when active, and always updates browser storage)
   */
  public async updateProfile(data: Partial<User>): Promise<{ success: boolean; user?: User }> {
    const current = this.currentUser;
    if (!current) return { success: false };

    try {
      const res = await fetch('/api/user/profile', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify(data),
      });

      if (res.ok) {
        const result = await res.json();
        if (result.success && result.user) {
          this.currentUser = { ...current, ...result.user, hasPurchased: current.hasPurchased };
          localStorage.setItem(USER_STORAGE_KEY, JSON.stringify(this.currentUser));
          this.notify();
          return { success: true, user: this.currentUser || undefined };
        }
      }
    } catch (err) {
      console.error('Update profile error:', err);
    }

    // Fallback: persist display preferences in browser storage
    this.currentUser = { ...current, ...data };
    localStorage.setItem(USER_STORAGE_KEY, JSON.stringify(this.currentUser));
    this.notify();
    return { success: true, user: this.currentUser };
  }

  private signOutLocal(): void {
    this.currentUser = null;
    localStorage.removeItem(USER_STORAGE_KEY);
    this.notify();
  }

  /**
   * Sign out / Clear browser profile & session
   */
  public signOut(): void {
    fetch('/api/auth/logout', {
      method: 'POST',
      credentials: 'include',
    }).catch(() => {});

    this.signOutLocal();
  }
}

export const AuthService = new AuthServiceImpl();
