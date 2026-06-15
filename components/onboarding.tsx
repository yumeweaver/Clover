"use client";

import * as React from "react";
import { setMeta } from "@/lib/db";
import { refreshRate } from "@/lib/fx";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Loader2, ArrowRight, Plus, X } from "lucide-react";
import { CURRENCY_CODES, CURRENCIES } from "@/hooks/use-currency";

export function Onboarding({ onComplete }: { onComplete: () => void }) {
  const [step, setStep] = React.useState(1);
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

  const handleNext = () => setStep((s) => s + 1);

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
        // Auto-generate 10 micro goals in 10% increments
        const steps = [0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1.0];
        const generatedMicro = steps.map(pct => ({
          amount: Math.round(parsedGoal * pct),
          achieved: false,
          label: `Save ${Math.round(parsedGoal * pct)}`
        }));
        await setMeta("smileyMicroGoals", generatedMicro);
      }

      // Fetch initial exchange rate if they differ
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

      // Save monthly budget and envelopes if enabled
      if (hasBudget && envelopes.length > 0) {
        await setMeta("defaultEnvelopes", envelopes);
        const totalAllocated = envelopes.reduce((sum, env) => sum + env.budgeted, 0);
        await setMeta("monthlyBudget", totalAllocated);
      }

      await setMeta("onboardingComplete", true);
      onComplete();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="flex min-h-[80vh] items-center justify-center p-4">
      <Card className="w-full max-w-md border-none shadow-2xl bg-card/80 backdrop-blur-xl">
        <CardHeader className="text-center space-y-2 pb-6">
          <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-primary/10 text-4xl">
            👋
          </div>
          <CardTitle className="text-3xl font-bold tracking-tight">
            {step === 1 && "Welcome to Journey"}
            {step === 2 && "Your Setup"}
            {step === 3 && "Savings Goal"}
            {step === 4 && "Almost there..."}
            {step === 5 && "Monthly Budget"}
          </CardTitle>
          <CardDescription className="text-base">
            {step === 1 && "Let's get your finances set up."}
            {step === 2 && "What currency do you spend in?"}
            {step === 3 && "How much do you want to save?"}
            {step === 4 && "Just one last detail."}
            {step === 5 && "Keep track of your monthly spending limit."}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="space-y-6">
            {step === 1 && (
              <div className="space-y-4 animate-in fade-in slide-in-from-bottom-4">
                <div className="space-y-2">
                  <Label htmlFor="name">What's your name?</Label>
                  <Input
                    id="name"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g. Raihan"
                    className="h-12 text-lg"
                    autoFocus
                    onKeyDown={(e) => { if (e.key === 'Enter' && name) handleNext(); }}
                  />
                </div>
                <Button className="w-full h-12 text-lg mt-4" onClick={handleNext} disabled={!name}>
                  Continue <ArrowRight className="ml-2 h-5 w-5" />
                </Button>
              </div>
            )}

            {step === 2 && (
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
                <Button className="w-full h-12 text-lg mt-4" onClick={handleNext}>
                  Continue <ArrowRight className="ml-2 h-5 w-5" />
                </Button>
              </div>
            )}

            {step === 3 && (
              <div className="space-y-4 animate-in fade-in slide-in-from-right-4">
                <div className="space-y-2">
                  <Label htmlFor="goal">Target Savings Amount</Label>
                  <Input
                    id="goal"
                    type="number"
                    value={goal}
                    onChange={(e) => setGoal(e.target.value)}
                    placeholder={`e.g. 1000`}
                    className="h-12 text-lg"
                    autoFocus
                    onKeyDown={(e) => { if (e.key === 'Enter' && goal) handleNext(); }}
                  />
                </div>
                <Button className="w-full h-12 text-lg mt-4" onClick={handleNext} disabled={!goal}>
                  Continue <ArrowRight className="ml-2 h-5 w-5" />
                </Button>
              </div>
            )}

            {step === 4 && (
              <div className="space-y-6 animate-in fade-in slide-in-from-right-4">
                <div className="flex flex-col space-y-4 rounded-lg border p-4">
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

                <Button className="w-full h-12 text-lg" onClick={handleNext}>
                  Continue <ArrowRight className="ml-2 h-5 w-5" />
                </Button>
              </div>
            )}

            {step === 5 && (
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
                      {/* Envelope form */}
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

                      {/* Envelopes list */}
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

                      {/* Summary */}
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
                  {saving ? (
                    <>
                      <Loader2 className="mr-2 h-5 w-5 animate-spin" /> Setting up...
                    </>
                  ) : (
                    "Finish Setup"
                  )}
                </Button>
              </div>
            )}
            
            {/* Progress dots */}
            <div className="flex justify-center gap-2 pt-4">
              {[1, 2, 3, 4, 5].map((i) => (
                <div
                  key={i}
                  className={`h-2 rounded-full transition-all ${
                    i === step ? "w-8 bg-primary" : "w-2 bg-muted"
                  }`}
                />
              ))}
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
