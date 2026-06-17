"use client";

import * as React from "react";
import { setMeta, importBackup, type Backup } from "@/lib/db";
import { triggerSync } from "@/lib/sync";
import { refreshRate } from "@/lib/fx";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Loader2, ArrowRight, Plus, X, Database, Cloud, Mail, Lock, UserPlus, UserCheck, Upload, FileJson } from "lucide-react";
import { CURRENCY_CODES, CURRENCIES } from "@/hooks/use-currency";
import { supabase, isSupabaseConfigured } from "@/lib/supabase";
import { toast } from "sonner";

type Step = 
  | 'welcome' 
  | 'new_storage' 
  | 'cloud_signup' 
  | 'old_storage' 
  | 'cloud_login' 
  | 'local_restore_choice' 
  | 'profile_setup' 
  | 'currency_setup' 
  | 'savings_goal' 
  | 'budget_setup';

export function Onboarding({ onComplete }: { onComplete: () => void }) {
  const [step, setStep] = React.useState<Step>('welcome');
  const [name, setName] = React.useState("");
  const [mainCurrency, setMainCurrency] = React.useState("BDT");
  const [goal, setGoal] = React.useState("");
  const [sameCurrency, setSameCurrency] = React.useState(false);
  const [goalCurrency, setGoalCurrency] = React.useState("USD");
  const [hasBudget, setHasBudget] = React.useState(false);
  const [envelopes, setEnvelopes] = React.useState<{ category: string; budgeted: number }[]>([]);
  const [envCategory, setEnvCategory] = React.useState("");
  const [envBudget, setEnvBudget] = React.useState("");
  const [saving, setSaving] = React.useState(false);
  
  const [authMode, setAuthMode] = React.useState<"login" | "signup" | "reset">("login");
  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [authLoading, setAuthLoading] = React.useState(false);

  const fileInputRef = React.useRef<HTMLInputElement>(null);

  const handleAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supabase) return;
    setAuthLoading(true);
    try {
      const finalEmail = email.includes("@") ? email : `${email}@clover.local`;
      if (authMode === "login") {
        const { error } = await supabase.auth.signInWithPassword({ email: finalEmail, password });
        if (error) throw error;
        toast.success("Logged in successfully!");
        // Old user login means they sync their data and finish onboarding
        await setMeta("onboardingComplete", true);
        triggerSync().catch(() => {});
        onComplete();
      } else if (authMode === "signup") {
        const { data, error } = await supabase.auth.signUp({ email: finalEmail, password });
        if (error) throw error;
        if (data?.user?.identities?.length === 0) {
          throw new Error("This username or email is already registered. Please log in instead.");
        }
        if (!data.session) {
          toast.success("Sign up successful! Please check your inbox to confirm your email, then log in.");
          setAuthMode("login");
          setStep("cloud_login");
        } else {
          toast.success("Sign up successful!");
          // New user sign up means they proceed to profile setup
          setStep('profile_setup');
        }
      } else if (authMode === "reset") {
        const { error } = await supabase.auth.resetPasswordForEmail(finalEmail, {
          redirectTo: window.location.origin + "/settings",
        });
        if (error) throw error;
        toast.success("A reset link will be sent if the account exists.");
        setAuthMode("login");
      }
    } catch (err: any) {
      toast.error(err.message || "Authentication failed");
    } finally {
      setAuthLoading(false);
    }
  };

  const doRestore = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      setSaving(true);
      const text = await file.text();
      const backup = JSON.parse(text) as Backup;
      await importBackup(backup, "replace");
      toast.success("Backup restored successfully");
      await setMeta("onboardingComplete", true);
      triggerSync().catch(() => {});
      onComplete();
    } catch (err) {
      toast.error("Restore failed", { description: String(err instanceof Error ? err.message : err) });
      setSaving(false);
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const handleFinish = async () => {
    setSaving(true);
    try {
      const finalGoalCurrency = sameCurrency ? mainCurrency : goalCurrency;

      // Save user preferences
      await setMeta("userName", name);
      await setMeta("mainCurrency", mainCurrency);
      await setMeta("goalCurrency", finalGoalCurrency);
      
      const parsedGoal = parseFloat(goal);
      if (!isNaN(parsedGoal) && parsedGoal > 0) {
        await setMeta("smileyGoal", parsedGoal);
        const steps = [0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1.0];
        const generatedMicro = steps.map(pct => ({
          amount: Math.round(parsedGoal * pct),
          achieved: false,
          label: `Save ${Math.round(parsedGoal * pct)}`
        }));
        await setMeta("smileyMicroGoals", generatedMicro);
      }

      if (mainCurrency !== finalGoalCurrency) {
        try {
          await refreshRate(mainCurrency, finalGoalCurrency);
        } catch (e) {
          console.warn("Failed to fetch initial exchange rate, defaulting to 1", e);
          await setMeta("exchangeRate", 1);
        }
      } else {
        await setMeta("exchangeRate", 1);
      }

      if (hasBudget && envelopes.length > 0) {
        await setMeta("defaultEnvelopes", envelopes);
        const totalAllocated = envelopes.reduce((sum, env) => sum + env.budgeted, 0);
        await setMeta("monthlyBudget", totalAllocated);
      }

      await setMeta("onboardingComplete", true);
      triggerSync().catch(() => {});
      onComplete();
    } finally {
      setSaving(false);
    }
  };

  // Determine header text based on step
  let title = "Welcome to Clover";
  let description = "Let's get your finances set up.";

  if (step === 'new_storage' || step === 'old_storage') {
    title = "Data Storage";
    description = "Where would you like to keep your data?";
  } else if (step === 'cloud_signup') {
    title = "Create Account";
    description = "Sign up to enable cloud sync.";
  } else if (step === 'cloud_login') {
    title = "Welcome Back";
    description = "Log in to sync your existing data.";
  } else if (step === 'local_restore_choice') {
    title = "Restore Backup";
    description = "How would you like to proceed?";
  } else if (step === 'profile_setup') {
    title = "Your Profile";
    description = "Let's personalize your experience.";
  } else if (step === 'currency_setup') {
    title = "Your Currency";
    description = "What currency do you spend in?";
  } else if (step === 'savings_goal') {
    title = "Savings Goal";
    description = "Set a target savings goal (optional).";
  } else if (step === 'budget_setup') {
    title = "Monthly Budget";
    description = "Keep track of your monthly spending limit.";
  }

  return (
    <div className="flex min-h-[80vh] items-center justify-center p-4">
      <Card className="w-full max-w-md border-none shadow-2xl bg-card/80 backdrop-blur-xl">
        <CardHeader className="text-center space-y-2 pb-6">
          <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-primary/10 text-4xl">
            {step.includes('cloud') ? '☁️' : step === 'local_restore_choice' ? '🔄' : (
              <img src="/icon.png" alt="Clover Logo" className="h-10 w-10 object-contain" />
            )}
          </div>
          <CardTitle className="text-3xl font-bold tracking-tight">{title}</CardTitle>
          <CardDescription className="text-base">{description}</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="space-y-6">
            
            {step === 'welcome' && (
              <div className="grid grid-cols-1 gap-4 animate-in fade-in slide-in-from-bottom-4">
                <div 
                  className="flex items-center p-4 rounded-xl border cursor-pointer hover:border-primary/50 transition-all"
                  onClick={() => setStep('new_storage')}
                >
                  <UserPlus className="h-6 w-6 text-primary mr-4" />
                  <div>
                    <h4 className="font-semibold">I'm a New User</h4>
                    <p className="text-xs text-muted-foreground">Start fresh with a new account</p>
                  </div>
                </div>
                <div 
                  className="flex items-center p-4 rounded-xl border cursor-pointer hover:border-primary/50 transition-all"
                  onClick={() => setStep('old_storage')}
                >
                  <UserCheck className="h-6 w-6 text-muted-foreground mr-4" />
                  <div>
                    <h4 className="font-semibold">I'm a Returning User</h4>
                    <p className="text-xs text-muted-foreground">Restore from backup or cloud</p>
                  </div>
                </div>
              </div>
            )}

            {step === 'new_storage' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 animate-in fade-in slide-in-from-right-4">
                <div 
                  className="flex flex-col p-4 rounded-xl border cursor-pointer hover:border-primary/50 transition-all"
                  onClick={() => setStep('profile_setup')}
                >
                  <Database className="h-6 w-6 text-muted-foreground mb-3" />
                  <h4 className="font-semibold text-sm">Local Only</h4>
                  <ul className="text-xs text-muted-foreground mt-2 space-y-1 list-disc pl-3">
                    <li>Full privacy</li>
                    <li>No account needed</li>
                    <li>Data stays on device</li>
                  </ul>
                </div>
                <div 
                  className="flex flex-col p-4 rounded-xl border cursor-pointer hover:border-primary/50 transition-all"
                  onClick={() => {
                    setAuthMode('signup');
                    setStep('cloud_signup');
                  }}
                >
                  <Cloud className="h-6 w-6 text-primary mb-3" />
                  <h4 className="font-semibold text-sm">Cloud Sync</h4>
                  <ul className="text-xs text-muted-foreground mt-2 space-y-1 list-disc pl-3">
                    <li>Cross-device sync</li>
                    <li>Secure backup</li>
                    <li>Access anywhere</li>
                  </ul>
                </div>
              </div>
            )}

            {step === 'old_storage' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 animate-in fade-in slide-in-from-right-4">
                <div 
                  className="flex flex-col p-4 rounded-xl border cursor-pointer hover:border-primary/50 transition-all"
                  onClick={() => setStep('local_restore_choice')}
                >
                  <Database className="h-6 w-6 text-muted-foreground mb-3" />
                  <h4 className="font-semibold text-sm">Local Backup</h4>
                  <p className="text-xs text-muted-foreground mt-2">I have a .json backup file</p>
                </div>
                <div 
                  className="flex flex-col p-4 rounded-xl border cursor-pointer hover:border-primary/50 transition-all"
                  onClick={() => {
                    setAuthMode('login');
                    setStep('cloud_login');
                  }}
                >
                  <Cloud className="h-6 w-6 text-primary mb-3" />
                  <h4 className="font-semibold text-sm">Cloud Sync</h4>
                  <p className="text-xs text-muted-foreground mt-2">My data is in the cloud</p>
                </div>
              </div>
            )}

            {step === 'local_restore_choice' && (
              <div className="grid grid-cols-1 gap-4 animate-in fade-in slide-in-from-right-4">
                <input
                  type="file"
                  accept=".json"
                  className="hidden"
                  ref={fileInputRef}
                  onChange={doRestore}
                />
                <Button 
                  variant="outline" 
                  className="h-16 justify-start px-4 text-left font-normal"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={saving}
                >
                  {saving ? <Loader2 className="mr-4 h-5 w-5 animate-spin" /> : <Upload className="mr-4 h-5 w-5 text-primary" />}
                  <div>
                    <div className="font-semibold">Import Backup File</div>
                    <div className="text-xs text-muted-foreground">Restore from your .json export</div>
                  </div>
                </Button>
                
                <div className="relative py-2">
                  <div className="absolute inset-0 flex items-center">
                    <span className="w-full border-t" />
                  </div>
                  <div className="relative flex justify-center text-xs uppercase">
                    <span className="bg-card px-2 text-muted-foreground">or</span>
                  </div>
                </div>

                <Button 
                  variant="outline" 
                  className="h-16 justify-start px-4 text-left font-normal"
                  onClick={() => setStep('profile_setup')}
                  disabled={saving}
                >
                  <FileJson className="mr-4 h-5 w-5 text-muted-foreground" />
                  <div>
                    <div className="font-semibold">Start Fresh</div>
                    <div className="text-xs text-muted-foreground">Ignore old data and create a new local save</div>
                  </div>
                </Button>
              </div>
            )}

            {(step === 'cloud_signup' || step === 'cloud_login') && (
              <div className="space-y-4 animate-in fade-in slide-in-from-right-4">
                <form onSubmit={handleAuth} className="space-y-4">
                  {authMode === "reset" && (
                    <div className="text-center space-y-1 py-2">
                      <h3 className="text-sm font-semibold">Reset Password</h3>
                      <p className="text-xs text-muted-foreground">Enter your email and we'll send you a reset link.</p>
                    </div>
                  )}
                  <div className="space-y-1.5">
                    <Label htmlFor="email" className="text-sm">Username or Email</Label>
                    <div className="relative">
                      <Mail className="absolute left-3 top-2.5 h-5 w-5 text-muted-foreground" />
                      <Input id="email" type="text" required value={email} onChange={e => setEmail(e.target.value)} className="pl-10 h-11" placeholder="username or you@example.com" autoFocus />
                    </div>
                  </div>
                  {authMode !== "reset" && (
                    <div className="space-y-1.5">
                      <div className="flex justify-between items-center">
                        <Label htmlFor="password" className="text-sm">Password</Label>
                        {authMode === "login" && (
                          <button type="button" onClick={() => setAuthMode("reset")} className="text-xs text-primary hover:underline">
                            Forgot password?
                          </button>
                        )}
                      </div>
                      <div className="relative">
                        <Lock className="absolute left-3 top-2.5 h-5 w-5 text-muted-foreground" />
                        <Input id="password" type="password" required value={password} onChange={e => setPassword(e.target.value)} className="pl-10 h-11" placeholder="••••••••" />
                      </div>
                    </div>
                  )}
                  <Button type="submit" className="w-full h-11 text-base mt-2" disabled={authLoading}>
                    {authLoading ? <><Loader2 className="mr-2 h-5 w-5 animate-spin" /> Please wait...</> : (authMode === "login" ? "Log In" : authMode === "signup" ? "Sign Up" : "Send Reset Link")}
                  </Button>
                  
                  {authMode === "reset" && (
                    <Button type="button" variant="ghost" className="w-full text-sm" onClick={() => setAuthMode("login")}>
                      Back to Login
                    </Button>
                  )}
                </form>
              </div>
            )}

            {step === 'profile_setup' && (
              <div className="space-y-4 animate-in fade-in slide-in-from-right-4">
                <div className="space-y-2">
                  <Label htmlFor="name">What's your name?</Label>
                  <Input
                    id="name"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g. Raihan"
                    className="h-12 text-lg"
                    autoFocus
                    onKeyDown={(e) => { if (e.key === 'Enter' && name) setStep('currency_setup'); }}
                  />
                </div>
                <Button className="w-full h-12 text-lg mt-4" onClick={() => setStep('currency_setup')} disabled={!name}>
                  Continue <ArrowRight className="ml-2 h-5 w-5" />
                </Button>
              </div>
            )}

            {step === 'currency_setup' && (
              <div className="space-y-4 animate-in fade-in slide-in-from-right-4">
                <div className="space-y-2">
                  <Label htmlFor="currency">Main Currency</Label>
                  <select
                    id="currency"
                    value={mainCurrency}
                    onChange={(e) => setMainCurrency(e.target.value)}
                    className="flex h-12 w-full rounded-md border border-input bg-background px-3 py-2 text-lg ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                  >
                    {CURRENCY_CODES.map((code) => (
                      <option key={code} value={code}>
                        {code} ({CURRENCIES[code]})
                      </option>
                    ))}
                  </select>
                </div>
                <Button className="w-full h-12 text-lg mt-4" onClick={() => setStep('savings_goal')}>
                  Continue <ArrowRight className="ml-2 h-5 w-5" />
                </Button>
              </div>
            )}

            {step === 'savings_goal' && (
              <div className="space-y-6 animate-in fade-in slide-in-from-right-4">
                <div className="space-y-4">
                  <div className="space-y-2">
                    <Label htmlFor="goal">Target Savings Amount (Optional)</Label>
                    <Input
                      id="goal"
                      type="number"
                      value={goal}
                      onChange={(e) => setGoal(e.target.value)}
                      placeholder={`e.g. 1000`}
                      className="h-12 text-lg"
                      autoFocus
                      onKeyDown={(e) => { if (e.key === 'Enter') setStep('budget_setup'); }}
                    />
                  </div>

                  <div className="flex flex-col space-y-4 rounded-lg border p-4 bg-background/50">
                    <div className="flex items-center justify-between">
                      <div className="space-y-0.5">
                        <Label className="text-base">Same Currency?</Label>
                        <p className="text-sm text-muted-foreground">
                          Is your savings goal in {mainCurrency}?
                        </p>
                      </div>
                      <Switch
                        checked={sameCurrency}
                        onCheckedChange={setSameCurrency}
                      />
                    </div>
                    
                    {!sameCurrency && (
                      <div className="pt-4 border-t space-y-2">
                        <Label htmlFor="goalCurrency">Goal Currency</Label>
                        <select
                          id="goalCurrency"
                          value={goalCurrency}
                          onChange={(e) => setGoalCurrency(e.target.value)}
                          className="flex h-12 w-full rounded-md border border-input bg-background px-3 py-2 text-lg ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                        >
                          {CURRENCY_CODES.filter(c => c !== mainCurrency).map((code) => (
                            <option key={code} value={code}>
                              {code} ({CURRENCIES[code]})
                            </option>
                          ))}
                        </select>
                      </div>
                    )}
                  </div>
                </div>

                <Button className="w-full h-12 text-lg" onClick={() => setStep('budget_setup')}>
                  {goal ? "Continue" : "Skip"} <ArrowRight className="ml-2 h-5 w-5" />
                </Button>
              </div>
            )}

            {step === 'budget_setup' && (
              <div className="space-y-6 animate-in fade-in slide-in-from-right-4">
                <div className="flex flex-col space-y-4 rounded-lg border p-4">
                  <div className="flex items-center justify-between">
                    <div className="space-y-0.5">
                      <Label className="text-base">Set Monthly Budget?</Label>
                      <p className="text-sm text-muted-foreground">
                        Define spending envelope limits for your expenses.
                      </p>
                    </div>
                    <Switch
                      checked={hasBudget}
                      onCheckedChange={setHasBudget}
                    />
                  </div>

                  {hasBudget && (
                    <div className="pt-4 border-t space-y-4">
                      <div className="space-y-3">
                        <Label className="text-sm font-semibold">Build Envelopes</Label>
                        <div className="flex gap-2">
                          <Input
                            placeholder="Category (e.g. Rent)"
                            value={envCategory}
                            onChange={(e) => setEnvCategory(e.target.value)}
                            className="flex-1"
                          />
                          <Input
                            type="number"
                            placeholder={`Amount (${mainCurrency})`}
                            value={envBudget}
                            onChange={(e) => setEnvBudget(e.target.value)}
                            className="w-28"
                          />
                          <Button
                            type="button"
                            onClick={() => {
                              const b = parseFloat(envBudget) || 0;
                              if (envCategory.trim() && b > 0) {
                                setEnvelopes([...envelopes, { category: envCategory.trim(), budgeted: b }]);
                                setEnvCategory("");
                                setEnvBudget("");
                              }
                            }}
                            disabled={!envCategory.trim() || !envBudget}
                            size="icon"
                            variant="secondary"
                          >
                            <Plus className="h-4 w-4" />
                          </Button>
                        </div>
                      </div>

                      {envelopes.length > 0 && (
                        <div className="space-y-2 max-h-40 overflow-y-auto border rounded-md p-2 divide-y divide-border/50">
                          {envelopes.map((env, idx) => (
                            <div key={idx} className="flex items-center justify-between py-1 text-sm">
                              <span className="font-medium">{env.category}</span>
                              <div className="flex items-center gap-2">
                                <span className="tabular-nums text-muted-foreground">{mainCurrency} {env.budgeted}</span>
                                <Button
                                  type="button"
                                  onClick={() => setEnvelopes(envelopes.filter((_, i) => i !== idx))}
                                  variant="ghost"
                                  size="icon"
                                  className="h-7 w-7 text-muted-foreground hover:text-destructive"
                                >
                                  <X className="h-3.5 w-3.5" />
                                </Button>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}

                      {envelopes.length > 0 && (
                        <div className="flex justify-between items-center text-sm font-bold border-t pt-2">
                          <span>Total Allocated</span>
                          <span>{mainCurrency} {envelopes.reduce((sum, env) => sum + env.budgeted, 0)}</span>
                        </div>
                      )}
                    </div>
                  )}
                </div>

                <Button className="w-full h-12 text-lg" onClick={handleFinish} disabled={saving || (hasBudget && envelopes.length === 0)}>
                  {saving ? <><Loader2 className="mr-2 h-5 w-5 animate-spin" /> Setting up...</> : "Finish Setup"}
                </Button>
              </div>
            )}
            
            {/* Progress dots - only show for profile setup steps */}
            {['profile_setup', 'currency_setup', 'savings_goal', 'budget_setup'].includes(step) && (
              <div className="flex justify-center gap-2 pt-4">
                {['profile_setup', 'currency_setup', 'savings_goal', 'budget_setup'].map((s, i) => (
                  <div
                    key={s}
                    className={`h-2 rounded-full transition-all ${
                      s === step ? "w-8 bg-primary" : "w-2 bg-muted"
                    }`}
                  />
                ))}
              </div>
            )}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
