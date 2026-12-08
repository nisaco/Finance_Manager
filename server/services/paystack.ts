import axios from 'axios';
import crypto from 'crypto';
import { dbManager } from '../db.js';
import { FundTransfer } from '../types.js';

const PAYSTACK_BASE_URL = 'https://api.paystack.co';

export interface PaystackBank {
  id: number;
  name: string;
  code: string;
  active: boolean;
  type: string;
  currency: string;
}

// Curated top banking & mobile money institutions for Ghana & West Africa
const FALLBACK_GHANA_BANKS: PaystackBank[] = [
  { id: 1, name: 'MTN Mobile Money Ghana', code: 'MTN', active: true, type: 'mobile_money', currency: 'GHS' },
  { id: 2, name: 'Vodafone / Telecel Cash Ghana', code: 'VOD', active: true, type: 'mobile_money', currency: 'GHS' },
  { id: 3, name: 'AirtelTigo Money Ghana', code: 'ATL', active: true, type: 'mobile_money', currency: 'GHS' },
  { id: 4, name: 'GCB Bank Limited', code: '040100', active: true, type: 'ghana_bank', currency: 'GHS' },
  { id: 5, name: 'Ecobank Ghana', code: '130100', active: true, type: 'ghana_bank', currency: 'GHS' },
  { id: 6, name: 'Standard Chartered Bank Ghana', code: '020100', active: true, type: 'ghana_bank', currency: 'GHS' },
  { id: 7, name: 'Stanbic Bank Ghana', code: '190100', active: true, type: 'ghana_bank', currency: 'GHS' },
  { id: 8, name: 'Absa Bank Ghana', code: '030100', active: true, type: 'ghana_bank', currency: 'GHS' },
  { id: 9, name: 'Fidelity Bank Ghana', code: '240100', active: true, type: 'ghana_bank', currency: 'GHS' },
  { id: 10, name: 'CalBank Limited', code: '140100', active: true, type: 'ghana_bank', currency: 'GHS' },
  { id: 11, name: 'Zenith Bank Ghana', code: '120100', active: true, type: 'ghana_bank', currency: 'GHS' },
  { id: 12, name: 'Access Bank Ghana', code: '280100', active: true, type: 'ghana_bank', currency: 'GHS' },
];

export class PaystackService {
  private getSecretKey(): string | undefined {
    return process.env.PAYSTACK_SECRET_KEY;
  }

  public isLiveMode(): boolean {
    const key = this.getSecretKey();
    return !!key && key.startsWith('sk_live_');
  }

  public isKeyConfigured(): boolean {
    const key = this.getSecretKey();
    return !!key && key.trim() !== '' && key !== 'sk_test_xxxxxxxx';
  }

  // 1. Fetch Banks and Mobile Money Providers
  public async getBanks(country = 'ghana'): Promise<PaystackBank[]> {
    const key = this.getSecretKey();
    const cleanCountry = typeof country === 'string' && /^[a-zA-Z_-]{2,32}$/.test(country.trim()) ? country.trim().toLowerCase() : 'ghana';
    if (this.isKeyConfigured()) {
      try {
        const res = await axios.get(`${PAYSTACK_BASE_URL}/bank?country=${encodeURIComponent(cleanCountry)}`, {
          headers: { Authorization: `Bearer ${key}` },
          timeout: 7000,
        });
        if (res.data?.data && Array.isArray(res.data.data)) {
          return res.data.data.map((b: any) => ({
            id: b.id,
            name: b.name,
            code: b.code,
            active: b.active ?? true,
            type: b.type || 'bank',
            currency: b.currency || 'GHS',
          }));
        }
      } catch (err: any) {
        console.warn('Paystack fetch banks failed or throttled, returning curated list:', err?.message);
      }
    }
    return FALLBACK_GHANA_BANKS;
  }

  // 2. Resolve Account / Mobile Money verification
  public async resolveAccount(accountNumber: string, bankCode: string): Promise<{ accountName: string; accountNumber: string; verified: boolean }> {
    const key = this.getSecretKey();
    const cleanNum = accountNumber.replace(/\s+/g, '');

    if (this.isKeyConfigured()) {
      try {
        const res = await axios.get(
          `${PAYSTACK_BASE_URL}/bank/resolve?account_number=${encodeURIComponent(cleanNum)}&bank_code=${encodeURIComponent(bankCode.trim())}`,
          {
            headers: { Authorization: `Bearer ${key}` },
            timeout: 8000,
          }
        );
        if (res.data?.data?.account_name) {
          return {
            accountName: res.data.data.account_name,
            accountNumber: res.data.data.account_number || cleanNum,
            verified: true,
          };
        }
      } catch (err: any) {
        console.warn('Paystack live account resolve error:', err?.response?.data || err?.message);
        if (this.isLiveMode()) {
          const errMsg = err?.response?.data?.message || 'Could not resolve account name. Please verify the account number and provider.';
          throw new Error(errMsg);
        }
      }
    }

    const bank = FALLBACK_GHANA_BANKS.find((b) => b.code === bankCode);
    const resolvedName = bank?.type === 'mobile_money'
      ? `Verified Mobile Money Subscriber (${cleanNum.slice(-4)})`
      : `Verified Account Holder (${cleanNum.slice(-4)})`;

    return {
      accountName: resolvedName,
      accountNumber: cleanNum,
      verified: false,
    };
  }

  // 3. Create Transfer Recipient
  public async createTransferRecipient(params: {
    name: string;
    accountNumber: string;
    bankCode: string;
    currency?: string;
    type?: string;
  }): Promise<{ recipientCode: string; details: any }> {
    const key = this.getSecretKey();
    const currency = params.currency || 'GHS';
    const isMobileMoney = ['MTN', 'VOD', 'ATL'].includes(params.bankCode);
    const recipientType = isMobileMoney ? 'mobile_money' : (params.type || 'ghipss');

    if (this.isKeyConfigured()) {
      try {
        const res = await axios.post(
          `${PAYSTACK_BASE_URL}/transferrecipient`,
          {
            type: recipientType,
            name: params.name,
            account_number: params.accountNumber,
            bank_code: params.bankCode,
            currency: currency,
          },
          {
            headers: {
              Authorization: `Bearer ${key}`,
              'Content-Type': 'application/json',
            },
            timeout: 9000,
          }
        );
        if (res.data?.data?.recipient_code) {
          return {
            recipientCode: res.data.data.recipient_code,
            details: res.data.data,
          };
        }
      } catch (err: any) {
        console.warn('Paystack recipient creation failed with live API:', err?.response?.data || err?.message);
      }
    }

    const simCode = `RCP_${isMobileMoney ? 'momo' : 'bank'}_${Math.random().toString(36).substring(2, 10)}`;
    return {
      recipientCode: simCode,
      details: {
        name: params.name,
        account_number: params.accountNumber,
        bank_code: params.bankCode,
        currency,
      },
    };
  }

  // 4. Initiate Goal Fund Transfer
  public async initiateTransfer(params: {
    goalId: string;
    profileId: string;
    amount: number;
    currency: string;
    recipientCode: string;
    reason: string;
  }): Promise<{ transfer: FundTransfer | null; reference: string; simulated: boolean }> {
    const key = this.getSecretKey();
    const reference = `LEDGER_${Date.now()}_${Math.random().toString(36).substring(2, 7).toUpperCase()}`;

    // Paystack amounts are in the smallest currency sub-units (e.g. 100 GHS = 10000 pesewas)
    const amountInSmallestUnit = Math.round(params.amount * 100);

    // Create database pending record
    await dbManager.createTransfer({
      profileId: params.profileId,
      goalId: params.goalId,
      amount: params.amount,
      currency: params.currency,
      direction: 'deposit',
      paystackReference: reference,
      status: 'pending',
      gatewayResponse: 'Transfer initiated via Paystack rail',
    });

    const isSimulatedCode =
      !params.recipientCode ||
      params.recipientCode.startsWith('RCP_test_') ||
      params.recipientCode.startsWith('RCP_momo_') ||
      params.recipientCode.startsWith('RCP_bank_');

    if (this.isKeyConfigured() && !isSimulatedCode) {
      try {
        const res = await axios.post(
          `${PAYSTACK_BASE_URL}/transfer`,
          {
            source: 'balance',
            amount: amountInSmallestUnit,
            recipient: params.recipientCode,
            reason: params.reason,
            reference: reference,
            currency: params.currency,
          },
          {
            headers: {
              Authorization: `Bearer ${key}`,
              'Content-Type': 'application/json',
            },
            timeout: 10000,
          }
        );

        if (res.data?.status && res.data.data) {
          const apiStatus = res.data.data.status;
          const status = apiStatus === 'success' ? 'success' : apiStatus === 'failed' ? 'failed' : 'pending';
          await dbManager.updateTransferStatus(
            reference,
            status,
            res.data.data,
            res.data.data.gateway_response || `Paystack transfer: ${status}`
          );
          return {
            transfer: await dbManager.getTransferByReference(reference),
            reference,
            simulated: false,
          };
        }
      } catch (err: any) {
        const errMsg = err?.response?.data?.message || err?.message || 'Paystack live transfer pending or rejected';
        await dbManager.updateTransferStatus(
          reference,
          'failed',
          err?.response?.data,
          errMsg
        );
        return {
          transfer: await dbManager.getTransferByReference(reference),
          reference,
          simulated: false,
        };
      }
    } else {
      // Sandbox mode / simulated recipient code
      await dbManager.updateTransferStatus(
        reference,
        'pending',
        undefined,
        'Sandbox transfer initiated. In live mode, balance is transferred via Paystack.'
      );
    }

    const currentTransfer = await dbManager.getTransferByReference(reference);
    return {
      transfer: currentTransfer,
      reference,
      simulated: !this.isKeyConfigured() || isSimulatedCode,
    };
  }

  // 5. Verify Webhook Signature
  public verifyWebhookSignature(rawBody: string, signatureHeader?: string): boolean {
    const secret = process.env.PAYSTACK_WEBHOOK_SECRET || this.getSecretKey();
    if (!secret || !signatureHeader || typeof signatureHeader !== 'string') return false;

    try {
      const hash = crypto.createHmac('sha512', secret).update(rawBody).digest('hex');
      const expectedBuf = Buffer.from(hash, 'utf8');
      const receivedBuf = Buffer.from(signatureHeader.trim().toLowerCase(), 'utf8');
      if (expectedBuf.length !== receivedBuf.length) return false;
      return crypto.timingSafeEqual(expectedBuf, receivedBuf);
    } catch (err) {
      console.error('Signature verification error:', err);
      return false;
    }
  }

  // 6. Check Transfer Status
  // STRICT RULE: A transfer must ONLY be marked successful when Paystack's API or webhook explicitly confirms it, never by default.
  public async checkTransferStatus(reference: string): Promise<FundTransfer | null> {
    const transfer = await dbManager.getTransferByReference(reference);
    if (!transfer) return null;

    const key = this.getSecretKey();
    if (this.isKeyConfigured()) {
      try {
        const res = await axios.get(`${PAYSTACK_BASE_URL}/transfer/verify/${encodeURIComponent(reference)}`, {
          headers: { Authorization: `Bearer ${key}` },
          timeout: 8000,
        });
        if (res.data?.data) {
          const rawStatus = res.data.data.status;
          let mappedStatus: 'success' | 'failed' | 'pending' = 'pending';
          if (rawStatus === 'success') {
            mappedStatus = 'success';
          } else if (rawStatus === 'failed' || rawStatus === 'reversed') {
            mappedStatus = 'failed';
          } else {
            mappedStatus = 'pending';
          }

          return await dbManager.updateTransferStatus(
            reference,
            mappedStatus,
            res.data.data,
            res.data.data.gateway_response || `Paystack status: ${rawStatus}`
          );
        }
      } catch (err: any) {
        // Quietly handle verify lookups for sandbox or unpropagated references
      }
    }

    // Return the existing transfer state
    return transfer;
  }

  // 7. Initialize Direct Paystack Deposit (Cards, Mobile Money, Bank)
  public async initializeDeposit(params: {
    email: string;
    amount: number;
    currency: string;
    goalId: string;
    profileId: string;
    callbackUrl?: string;
  }): Promise<{
    authorizationUrl: string;
    accessCode: string;
    reference: string;
    simulated: boolean;
  }> {
    const key = this.getSecretKey();
    const reference = `LEDGER_DEP_${Date.now()}_${Math.random().toString(36).substring(2, 7).toUpperCase()}`;
    const amountInSmallestUnit = Math.round(params.amount * 100);

    // Create database transfer / deposit record with direction: 'deposit'
    await dbManager.createTransfer({
      profileId: params.profileId,
      goalId: params.goalId,
      amount: params.amount,
      currency: params.currency,
      direction: 'deposit',
      paystackReference: reference,
      status: 'pending',
      gatewayResponse: 'Awaiting Paystack checkout settlement',
    });

    if (this.isKeyConfigured()) {
      try {
        const res = await axios.post(
          `${PAYSTACK_BASE_URL}/transaction/initialize`,
          {
            email: params.email,
            amount: amountInSmallestUnit,
            currency: params.currency || 'GHS',
            reference: reference,
            callback_url: params.callbackUrl,
            channels: ['card', 'mobile_money', 'bank', 'ussd', 'bank_transfer', 'qr'],
            metadata: {
              goalId: params.goalId,
              profileId: params.profileId,
              custom_fields: [
                { display_name: 'Vault ID', variable_name: 'goal_id', value: params.goalId },
                { display_name: 'Profile ID', variable_name: 'profile_id', value: params.profileId },
              ],
            },
          },
          {
            headers: {
              Authorization: `Bearer ${key}`,
              'Content-Type': 'application/json',
            },
            timeout: 9000,
          }
        );

        if (res.data?.status && res.data?.data) {
          return {
            authorizationUrl: res.data.data.authorization_url,
            accessCode: res.data.data.access_code,
            reference,
            simulated: false,
          };
        }
      } catch (err: any) {
        console.warn('Paystack live transaction initialize failed, falling back to simulated rail:', err?.response?.data || err?.message);
      }
    }

    // Sandbox / Test fallback
    return {
      authorizationUrl: `https://checkout.paystack.com/simulate/${reference}`,
      accessCode: `sim_acc_${Math.random().toString(36).substring(2, 9)}`,
      reference,
      simulated: true,
    };
  }

  // 8. Verify Direct Paystack Deposit
  public async verifyDeposit(reference: string): Promise<{
    status: 'success' | 'failed' | 'pending';
    message: string;
    transfer: FundTransfer | null;
    goal?: any;
  }> {
    const key = this.getSecretKey();
    const existing = await dbManager.getTransferByReference(reference);
    if (!existing) {
      return { status: 'failed', message: 'Transaction reference not found', transfer: null };
    }

    if (existing.status === 'success') {
      const goal = await dbManager.getGoal(existing.goalId);
      return { status: 'success', message: 'Deposit already verified and credited to vault', transfer: existing, goal };
    }

    let isSuccess = false;
    let gatewayMessage = 'Payment confirmed';
    let rawData: any = null;

    if (this.isKeyConfigured()) {
      try {
        const res = await axios.get(`${PAYSTACK_BASE_URL}/transaction/verify/${encodeURIComponent(reference)}`, {
          headers: { Authorization: `Bearer ${key}` },
          timeout: 9000,
        });

        rawData = res.data?.data;
        if (rawData?.status === 'success') {
          const paidAmountUnits = Number(((rawData.amount || 0) / 100).toFixed(2));
          if (paidAmountUnits + 0.01 >= Number(existing.amount || 0)) {
            isSuccess = true;
            gatewayMessage = rawData.gateway_response || 'Paystack payment successful';
          }
        } else if (rawData?.status === 'failed') {
          await dbManager.updateTransferStatus(reference, 'failed', rawData, rawData.gateway_response || 'Payment declined');
          return { status: 'failed', message: rawData.gateway_response || 'Payment failed', transfer: await dbManager.getTransferByReference(reference) };
        }
      } catch (err: any) {
        console.warn('Live verify transaction failed:', err?.response?.data || err?.message);
      }
    } else {
      // Simulated sandbox mode ONLY when no Paystack secret key is configured
      isSuccess = true;
      gatewayMessage = 'Sandbox payment simulation confirmed via Paystack Test rail';
    }

    if (isSuccess) {
      const updatedTransfer = await dbManager.updateTransferStatus(reference, 'success', rawData, gatewayMessage);
      const goal = await dbManager.getGoal(existing.goalId);
      return {
        status: 'success',
        message: gatewayMessage,
        transfer: updatedTransfer,
        goal,
      };
    }

    return {
      status: 'pending',
      message: 'Payment is still in progress. Please check again in a few moments.',
      transfer: existing,
    };
  }
}

export const paystackService = new PaystackService();
