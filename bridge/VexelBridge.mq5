//+------------------------------------------------------------------+
//|                                                  VexelBridge.mq5 |
//|                     Vexel — Low-Latency MT5 Bridge EA            |
//|         Copyright 2026 ByteKen — SPDX-License-Identifier: Apache-2.0
//|         Protocol: vexel.bridge.v1 (newline-delimited JSON)       |
//|         Zero external #include dependencies (native OrderSend)   |
//+------------------------------------------------------------------+
#property strict
#property copyright "Copyright 2026 ByteKen (Apache-2.0)"
#property link      "https://github.com/ByteKen/vexel"
#property version   "1.45"
#property description "Streams raw MT5 symbols, ticks, pending orders, closed deals, and executes orders for Vexel over Named Pipe or Local TCP."

enum ENUM_VEXEL_TRANSPORT {
   TRANSPORT_AUTO       = 0, // Auto (Named Pipe first, fallback to Local TCP 127.0.0.1:7410)
   TRANSPORT_NAMED_PIPE = 1, // Windows Named Pipe only (\\.\pipe\vexel-mt5-bridge)
   TRANSPORT_LOCAL_TCP  = 2  // Local TCP Socket only (127.0.0.1:7410)
};

input ENUM_VEXEL_TRANSPORT InpTransport   = TRANSPORT_AUTO;
input string               InpPipeName    = "\\\\.\\pipe\\vexel-mt5-bridge";
input string               InpTcpHost     = "127.0.0.1";
input int                  InpTcpPort     = 7410;
input ulong                InpMagicNumber = 741001;
input ulong                InpDeviationPt = 20;

#import "kernel32.dll"
   long CreateFileW(string lpFileName, uint dwDesiredAccess, uint dwShareMode, long lpSecurityAttributes,
                    uint dwCreationDisposition, uint dwFlagsAndAttributes, long hTemplateFile);
   int  PeekNamedPipe(long hNamedPipe, uchar &lpBuffer[], uint nBufferSize, uint &lpBytesRead,
                      uint &lpTotalBytesAvail, uint &lpBytesLeftThisMessage);
   int  ReadFile(long hFile, uchar &lpBuffer[], uint nNumberOfBytesToRead, uint &lpNumberOfBytesRead, long lpOverlapped);
   int  WriteFile(long hFile, const uchar &lpBuffer[], uint nNumberOfBytesToWrite, uint &lpNumberOfBytesWritten, long lpOverlapped);
   int  CloseHandle(long hObject);
   uint GetLastError();
#import

#define VEXEL_GENERIC_READ   0x80000000
#define VEXEL_GENERIC_WRITE  0x40000000
#define VEXEL_OPEN_EXISTING  3
#define VEXEL_BAD_HANDLE     (-1)

long            g_pipe            = VEXEL_BAD_HANDLE;
int             g_socket          = VEXEL_BAD_HANDLE;
bool            g_usingPipe       = false;
bool            g_connected       = false;
string          g_rxBuffer        = "";
ENUM_TIMEFRAMES g_tf              = PERIOD_M15;
ulong           g_lastReconnectMs = 0;
ulong           g_lastHeartbeatMs = 0;
ulong           g_lastAccountMs   = 0;
ulong           g_lastTickPushMs  = 0;
ulong           g_lastDiagLogMs   = 0;
#define VEXEL_MAX_SYMBOLS    32

string          g_canonSymbols[];
string          g_brokerSymbols[];
long            g_lastTickMsc[];
int             g_symbolCount     = 0;

string JsonEscape(const string s) {
   string out = s;
   StringReplace(out, "\\", "\\\\");
   StringReplace(out, "\"", "\\\"");
   StringReplace(out, "\r", "");
   StringReplace(out, "\n", " ");
   return out;
}

string ExtractJsonString(const string json, const string key) {
   string needle = "\"" + key + "\":\"";
   int p = StringFind(json, needle);
   if(p < 0) return "";
   int start = p + StringLen(needle);
   int end = StringFind(json, "\"", start);
   if(end < 0) return "";
   return StringSubstr(json, start, end - start);
}

double ExtractJsonNumber(const string json, const string key, const double fallback = 0.0) {
   string needle = "\"" + key + "\":";
   int p = StringFind(json, needle);
   if(p < 0) return fallback;
   int start = p + StringLen(needle);
   int len = StringLen(json);
   int i = start;
   while(i < len) {
      ushort ch = StringGetCharacter(json, i);
      if((ch >= '0' && ch <= '9') || ch == '.' || ch == '-' || ch == '+') i++;
      else break;
   }
   if(i == start) return fallback;
   return StringToDouble(StringSubstr(json, start, i - start));
}

int ParseJsonStringArray(const string json, const string key, string &out[]) {
   ArrayResize(out, 0);
   string needle = "\"" + key + "\":[";
   int p = StringFind(json, needle);
   if(p < 0) return 0;
   int i = p + StringLen(needle);
   int end = StringFind(json, "]", i);
   if(end < 0) return 0;
   int count = 0;
   while(i < end && count < VEXEL_MAX_SYMBOLS) {
      int q1 = StringFind(json, "\"", i);
      if(q1 < 0 || q1 >= end) break;
      int q2 = StringFind(json, "\"", q1 + 1);
      if(q2 < 0 || q2 >= end) break;
      string val = StringSubstr(json, q1 + 1, q2 - q1 - 1);
      StringTrimLeft(val);
      StringTrimRight(val);
      if(StringLen(val) > 0) {
         ArrayResize(out, count + 1);
         out[count] = val;
         count++;
      }
      i = q2 + 1;
   }
   return count;
}

bool SymbolExistsSilent(const string name) {
   if(name == "") return false;
   bool isCustom = false;
   return SymbolExist(name, isCustom);
}

bool TrySelectSymbol(const string name) {
   if(name == "") return false;
   if(SymbolSelect(name, true)) return true;
   return false;
}

string FindBrokerSymbol(const string canon, const bool selectInWatch) {
   if(selectInWatch ? TrySelectSymbol(canon) : SymbolExistsSilent(canon)) return canon;
   if(canon == "XAUUSD") {
      string cands[5] = {"GOLD", "GOLD#", "GOLDmicro", "GOLD.r", "GOLDm"};
      for(int i = 0; i < 5; i++) if(selectInWatch ? TrySelectSymbol(cands[i]) : SymbolExistsSilent(cands[i])) return cands[i];
   } else if(canon == "XAGUSD") {
      string cands[4] = {"SILVER", "SILVER#", "SILVERmicro", "SILVERm"};
      for(int i = 0; i < 4; i++) if(selectInWatch ? TrySelectSymbol(cands[i]) : SymbolExistsSilent(cands[i])) return cands[i];
   } else if(canon == "NAS100") {
      string cands[6] = {"US100Cash", "US100", "USTEC", "NDX100", "US100.cash", "USTEC.r"};
      for(int i = 0; i < 6; i++) if(selectInWatch ? TrySelectSymbol(cands[i]) : SymbolExistsSilent(cands[i])) return cands[i];
   } else if(canon == "US30") {
      string cands[5] = {"US30Cash", "DJ30", "WS30", "US30.cash", "DJI30"};
      for(int i = 0; i < 5; i++) if(selectInWatch ? TrySelectSymbol(cands[i]) : SymbolExistsSilent(cands[i])) return cands[i];
   } else if(canon == "US500") {
      string cands[5] = {"US500Cash", "SPX500", "SP500", "US500.cash", "SPX"};
      for(int i = 0; i < 5; i++) if(selectInWatch ? TrySelectSymbol(cands[i]) : SymbolExistsSilent(cands[i])) return cands[i];
   } else if(canon == "GER40") {
      string cands[5] = {"GER40Cash", "DE40", "DAX40", "GER40.cash", "DE40Cash"};
      for(int i = 0; i < 5; i++) if(selectInWatch ? TrySelectSymbol(cands[i]) : SymbolExistsSilent(cands[i])) return cands[i];
   } else if(canon == "UK100") {
      string cands[4] = {"UK100Cash", "FTSE100", "UK100.cash", "FTSE"};
      for(int i = 0; i < 4; i++) if(selectInWatch ? TrySelectSymbol(cands[i]) : SymbolExistsSilent(cands[i])) return cands[i];
   } else if(canon == "JP225") {
      string cands[4] = {"JP225Cash", "NK225", "JP225.cash", "NIKKEI225"};
      for(int i = 0; i < 4; i++) if(selectInWatch ? TrySelectSymbol(cands[i]) : SymbolExistsSilent(cands[i])) return cands[i];
   } else if(canon == "USOIL") {
      string cands[5] = {"OILCash", "WTI", "XTIUSD", "USOUSD", "USOIL.cash"};
      for(int i = 0; i < 5; i++) if(selectInWatch ? TrySelectSymbol(cands[i]) : SymbolExistsSilent(cands[i])) return cands[i];
   } else if(canon == "UKOIL") {
      string cands[4] = {"BRENT", "XBRUSD", "UKOUSD", "OILMn"};
      for(int i = 0; i < 4; i++) if(selectInWatch ? TrySelectSymbol(cands[i]) : SymbolExistsSilent(cands[i])) return cands[i];
   } else if(canon == "BTCUSD") {
      string cands[3] = {"BITCOIN", "BTCUSD#", "BTCUSDm"};
      for(int i = 0; i < 3; i++) if(selectInWatch ? TrySelectSymbol(cands[i]) : SymbolExistsSilent(cands[i])) return cands[i];
   }
   string suffixes[10] = {"#", "m", "micro", ".r", ".raw", ".", "c", ".pro", "_i", "Cash"};
   for(int i = 0; i < 10; i++) {
      string cand = canon + suffixes[i];
      if(selectInWatch ? TrySelectSymbol(cand) : SymbolExistsSilent(cand)) return cand;
   }
   return selectInWatch ? canon : "";
}

string ResolveBrokerSymbol(const string canon) {
   return FindBrokerSymbol(canon, true);
}

void InitDefaultSymbols() {
   int mwTotal = SymbolsTotal(true);
   int count = MathMin(mwTotal, VEXEL_MAX_SYMBOLS);
   if(count > 0) {
      g_symbolCount = count;
      ArrayResize(g_canonSymbols, count);
      ArrayResize(g_brokerSymbols, count);
      ArrayResize(g_lastTickMsc, count);
      for(int i = 0; i < count; i++) {
         string raw = SymbolName(i, true);
         g_canonSymbols[i] = raw;
         g_brokerSymbols[i] = raw;
         g_lastTickMsc[i] = 0;
      }
      return;
   }
   g_symbolCount = 1;
   ArrayResize(g_canonSymbols, 1);
   ArrayResize(g_brokerSymbols, 1);
   ArrayResize(g_lastTickMsc, 1);
   g_canonSymbols[0] = _Symbol;
   g_brokerSymbols[0] = _Symbol;
   g_lastTickMsc[0] = 0;
}

void RefreshBrokerSymbolMap() {
   if(g_symbolCount <= 0) InitDefaultSymbols();
   ArrayResize(g_brokerSymbols, g_symbolCount);
   ArrayResize(g_lastTickMsc, g_symbolCount);
   for(int i = 0; i < g_symbolCount; i++) {
      string raw = ResolveBrokerSymbol(g_canonSymbols[i]);
      g_canonSymbols[i] = raw;
      g_brokerSymbols[i] = raw;
      g_lastTickMsc[i] = 0;
   }
}

void ApplySubscribedSymbols(const string &next[]) {
   int n = ArraySize(next);
   if(n <= 0) return;
   string unique[];
   int count = 0;
   for(int i = 0; i < n && count < VEXEL_MAX_SYMBOLS; i++) {
      string raw = ResolveBrokerSymbol(next[i]);
      if(raw == "") continue;
      bool dup = false;
      for(int k = 0; k < count; k++) {
         if(unique[k] == raw) { dup = true; break; }
      }
      if(!dup) {
         ArrayResize(unique, count + 1);
         unique[count] = raw;
         count++;
      }
   }
   if(count <= 0) return;
   g_symbolCount = count;
   ArrayResize(g_canonSymbols, count);
   ArrayResize(g_brokerSymbols, count);
   ArrayResize(g_lastTickMsc, count);
   for(int i = 0; i < count; i++) {
      g_canonSymbols[i] = unique[i];
      g_brokerSymbols[i] = unique[i];
      g_lastTickMsc[i] = 0;
   }
}

string FormatSymbolInfoJson(const string sym, const bool selected) {
   string desc = SymbolInfoString(sym, SYMBOL_DESCRIPTION);
   string path = SymbolInfoString(sym, SYMBOL_PATH);
   int digits = (int)SymbolInfoInteger(sym, SYMBOL_DIGITS);
   if(digits < 0) digits = 2;
   double point = SymbolInfoDouble(sym, SYMBOL_POINT);
   double tickSize = SymbolInfoDouble(sym, SYMBOL_TRADE_TICK_SIZE);
   double tickVal = SymbolInfoDouble(sym, SYMBOL_TRADE_TICK_VALUE);
   double contract = SymbolInfoDouble(sym, SYMBOL_TRADE_CONTRACT_SIZE);
   double vMin = SymbolInfoDouble(sym, SYMBOL_VOLUME_MIN);
   double vMax = SymbolInfoDouble(sym, SYMBOL_VOLUME_MAX);
   double vStep = SymbolInfoDouble(sym, SYMBOL_VOLUME_STEP);
   return StringFormat(
      "{\"name\":\"%s\",\"description\":\"%s\",\"path\":\"%s\",\"digits\":%d,\"point\":%.8g,\"tickSize\":%.8g,\"tickValue\":%.6g,\"contractSize\":%.6g,\"volMin\":%.4g,\"volMax\":%.6g,\"volStep\":%.4g,\"selected\":%s}",
      JsonEscape(sym), JsonEscape(desc), JsonEscape(path), digits,
      point, tickSize, tickVal, contract, vMin, vMax, vStep,
      selected ? "true" : "false"
   );
}

void SendSymbolsSnapshot() {
   int totalAll = SymbolsTotal(false);
   int mwTotal = SymbolsTotal(true);
   int cap = MathMin(mwTotal, 150);
   string rows = "";
   for(int i = 0; i < cap; i++) {
      string sym = SymbolName(i, true);
      if(sym == "") continue;
      if(StringLen(rows) > 0) StringAdd(rows, ",");
      StringAdd(rows, FormatSymbolInfoJson(sym, true));
   }

   string known[28] = {
      "XAUUSD","XAGUSD","USOIL","UKOIL",
      "EURUSD","GBPUSD","USDJPY","USDCHF","AUDUSD","USDCAD","NZDUSD",
      "GBPJPY","EURJPY","EURGBP","AUDJPY","CADJPY","EURAUD","GBPAUD",
      "NAS100","US30","US500","GER40","UK100","JP225",
      "BTCUSD","ETHUSD","SOLUSD","XRPUSD"
   };
   string aliasPairs = "";
   for(int i = 0; i < 28; i++) {
      string found = FindBrokerSymbol(known[i], false);
      if(found != "") {
         if(StringLen(aliasPairs) > 0) StringAdd(aliasPairs, ",");
         StringAdd(aliasPairs, StringFormat("\"%s\":\"%s\"", known[i], JsonEscape(found)));
      }
   }

   string msg = StringFormat(
      "{\"type\":\"symbols_snapshot\",\"server\":\"%s\",\"total\":%d,\"aliases\":{%s},\"symbols\":[%s]}",
      JsonEscape(AccountInfoString(ACCOUNT_SERVER)), totalAll, aliasPairs, rows
   );
   SendLine(msg);
}

void HandleSymbolsSearch(const string line) {
   string reqId = ExtractJsonString(line, "req_id");
   string rawQ = ExtractJsonString(line, "query");
   int limit = (int)ExtractJsonNumber(line, "limit", 60);
   if(limit < 1) limit = 1;
   if(limit > 100) limit = 100;

   string q = rawQ;
   StringTrimLeft(q);
   StringTrimRight(q);
   StringToUpper(q);
   bool emptyQ = (StringLen(q) == 0);

   int totalAll = SymbolsTotal(false);
   string exact[]; string prefix[]; string selectedHits[]; string otherHits[];
   int nExact = 0, nPrefix = 0, nSel = 0, nOther = 0;

   for(int i = 0; i < totalAll; i++) {
      string sym = SymbolName(i, false);
      if(sym == "") continue;
      bool isSel = (SymbolInfoInteger(sym, SYMBOL_SELECT) != 0);
      if(emptyQ) {
         if(isSel && nSel < limit) { ArrayResize(selectedHits, nSel + 1, 32); selectedHits[nSel++] = sym; }
         else if(!isSel && nOther < limit) { ArrayResize(otherHits, nOther + 1, 32); otherHits[nOther++] = sym; }
         if(nSel >= limit) break;
         continue;
      }
      string uSym = sym; StringToUpper(uSym);
      if(uSym == q) {
         ArrayResize(exact, nExact + 1, 8); exact[nExact++] = sym;
         continue;
      }
      int posName = StringFind(uSym, q);
      if(posName == 0) {
         if(nPrefix < limit) { ArrayResize(prefix, nPrefix + 1, 32); prefix[nPrefix++] = sym; }
         continue;
      }
      bool matched = (posName > 0);
      if(!matched) {
         string uDesc = SymbolInfoString(sym, SYMBOL_DESCRIPTION); StringToUpper(uDesc);
         if(StringFind(uDesc, q) >= 0) matched = true;
         else {
            string uPath = SymbolInfoString(sym, SYMBOL_PATH); StringToUpper(uPath);
            if(StringFind(uPath, q) >= 0) matched = true;
         }
      }
      if(matched) {
         if(isSel && nSel < limit) { ArrayResize(selectedHits, nSel + 1, 32); selectedHits[nSel++] = sym; }
         else if(!isSel && nOther < limit) { ArrayResize(otherHits, nOther + 1, 32); otherHits[nOther++] = sym; }
      }
   }

   string rows = "";
   int emitted = 0;
   for(int i = 0; i < nExact && emitted < limit; i++) {
      if(emitted > 0) StringAdd(rows, ",");
      StringAdd(rows, FormatSymbolInfoJson(exact[i], SymbolInfoInteger(exact[i], SYMBOL_SELECT) != 0));
      emitted++;
   }
   for(int i = 0; i < nPrefix && emitted < limit; i++) {
      if(emitted > 0) StringAdd(rows, ",");
      StringAdd(rows, FormatSymbolInfoJson(prefix[i], SymbolInfoInteger(prefix[i], SYMBOL_SELECT) != 0));
      emitted++;
   }
   for(int i = 0; i < nSel && emitted < limit; i++) {
      if(emitted > 0) StringAdd(rows, ",");
      StringAdd(rows, FormatSymbolInfoJson(selectedHits[i], true));
      emitted++;
   }
   for(int i = 0; i < nOther && emitted < limit; i++) {
      if(emitted > 0) StringAdd(rows, ",");
      StringAdd(rows, FormatSymbolInfoJson(otherHits[i], false));
      emitted++;
   }

   SendLine(StringFormat(
      "{\"type\":\"symbols_res\",\"req_id\":\"%s\",\"total\":%d,\"symbols\":[%s]}",
      JsonEscape(reqId), totalAll, rows
   ));
}

ENUM_TIMEFRAMES ParseTimeframe(const string raw) {
   string tf = raw;
   StringToUpper(tf);
   if(tf == "1M"  || tf == "M1")  return PERIOD_M1;
   if(tf == "5M"  || tf == "M5")  return PERIOD_M5;
   if(tf == "15M" || tf == "M15") return PERIOD_M15;
   if(tf == "1H"  || tf == "H1")  return PERIOD_H1;
   if(tf == "4H"  || tf == "H4")  return PERIOD_H4;
   if(tf == "1D"  || tf == "D1")  return PERIOD_D1;
   if(tf == "1W"  || tf == "W1")  return PERIOD_W1;
   return PERIOD_M15;
}

ENUM_ORDER_TYPE_FILLING ResolveFillingMode(const string sym) {
   long mode = SymbolInfoInteger(sym, SYMBOL_FILLING_MODE);
   if((mode & SYMBOL_FILLING_IOC) != 0) return ORDER_FILLING_IOC;
   if((mode & SYMBOL_FILLING_FOK) != 0) return ORDER_FILLING_FOK;
   return ORDER_FILLING_RETURN;
}

bool IsTradeRetcodeOk(const uint code) {
   return (code == TRADE_RETCODE_DONE || code == TRADE_RETCODE_PLACED || code == TRADE_RETCODE_DONE_PARTIAL);
}

void DisconnectBridge(const string reason) {
   if(g_connected) Print("[VexelBridge] Disconnected: ", reason);
   if(g_pipe != VEXEL_BAD_HANDLE) { CloseHandle(g_pipe); g_pipe = VEXEL_BAD_HANDLE; }
   if(g_socket != VEXEL_BAD_HANDLE) { SocketClose(g_socket); g_socket = VEXEL_BAD_HANDLE; }
   g_connected = false;
   g_usingPipe = false;
   g_rxBuffer = "";
}

bool SendLine(const string json) {
   if(!g_connected) return false;
   string payload = json + "\n";
   uchar bytes[];
   int total = StringToCharArray(payload, bytes, 0, WHOLE_ARRAY, CP_UTF8) - 1;
   if(total <= 0) return true;

   int offset = 0;
   while(offset < total) {
      int chunkLen = MathMin(total - offset, 16384);
      uchar chunk[];
      ArrayCopy(chunk, bytes, 0, offset, chunkLen);
      if(g_usingPipe) {
         uint written = 0;
         if(WriteFile(g_pipe, chunk, (uint)chunkLen, written, 0) == 0 || written == 0) {
            DisconnectBridge(StringFormat("pipe write err=%u", kernel32::GetLastError()));
            return false;
         }
         offset += (int)written;
      } else {
         int sent = SocketSend(g_socket, chunk, chunkLen);
         if(sent <= 0) {
            DisconnectBridge(StringFormat("tcp send err=%d", ::GetLastError()));
            return false;
         }
         offset += sent;
      }
   }
   return true;
}

string ToCanonicalSymbol(const string brokerSym) {
   return brokerSym;
}

void SendAccountState() {
   string msg = StringFormat(
      "{\"type\":\"account_state\",\"account\":{\"login\":\"%I64d\",\"server\":\"%s\",\"balance\":%.2f,\"equity\":%.2f,\"freeMargin\":%.2f,\"currency\":\"%s\",\"leverage\":%I64d}}",
      AccountInfoInteger(ACCOUNT_LOGIN),
      JsonEscape(AccountInfoString(ACCOUNT_SERVER)),
      AccountInfoDouble(ACCOUNT_BALANCE),
      AccountInfoDouble(ACCOUNT_EQUITY),
      AccountInfoDouble(ACCOUNT_MARGIN_FREE),
      JsonEscape(AccountInfoString(ACCOUNT_CURRENCY)),
      AccountInfoInteger(ACCOUNT_LEVERAGE)
   );
   SendLine(msg);
}

void SendPositionsSnapshot() {
   string rows = "";
   int total = PositionsTotal();
   for(int i = 0; i < total; i++) {
      ulong ticket = PositionGetTicket(i);
      if(ticket == 0 || !PositionSelectByTicket(ticket)) continue;
      string bsym = PositionGetString(POSITION_SYMBOL);
      string sym = ToCanonicalSymbol(bsym);
      int digits = (int)SymbolInfoInteger(bsym, SYMBOL_DIGITS);
      string side = (PositionGetInteger(POSITION_TYPE) == POSITION_TYPE_BUY) ? "LONG" : "SHORT";
      if(StringLen(rows) > 0) rows += ",";
      rows += StringFormat(
         "{\"id\":\"%I64u\",\"symbol\":\"%s\",\"side\":\"%s\",\"lots\":%.2f,\"entry\":%.*f,\"stopLoss\":%.*f,\"takeProfit\":%.*f,\"profit\":%.2f}",
         ticket, JsonEscape(sym), side,
         PositionGetDouble(POSITION_VOLUME),
         digits, PositionGetDouble(POSITION_PRICE_OPEN),
         digits, PositionGetDouble(POSITION_SL),
         digits, PositionGetDouble(POSITION_TP),
         PositionGetDouble(POSITION_PROFIT)
      );
   }
   SendLine("{\"type\":\"positions_snapshot\",\"positions\":[" + rows + "]}");
}

long BrokerUtcOffsetSec() {
   long srv = (long)TimeTradeServer();
   long gmt = (long)TimeGMT();
   if(srv > 0 && gmt > 0) {
      long diff = srv - gmt;
      if(MathAbs(diff) <= 50400) return (long)MathRound((double)diff / 1800.0) * 1800;
   }
   return 0;
}

string FormatUtcIso(const datetime brokerTime) {
   datetime utc = (datetime)((long)brokerTime - BrokerUtcOffsetSec());
   string s = TimeToString(utc, TIME_DATE | TIME_SECONDS);
   StringReplace(s, ".", "-");
   StringReplace(s, " ", "T");
   return s + "Z";
}

string DealReasonLabel(const long reason) {
   if(reason == DEAL_REASON_TP)     return "TP hit";
   if(reason == DEAL_REASON_SL)     return "SL hit";
   if(reason == DEAL_REASON_SO)     return "Stop out";
   if(reason == DEAL_REASON_MOBILE) return "MT5 mobile";
   if(reason == DEAL_REASON_WEB)    return "MT5 web";
   if(reason == DEAL_REASON_EXPERT) return "Vexel / EA";
   return "MT5 close";
}

void SendPendingOrdersSnapshot() {
   string rows = "";
   int total = OrdersTotal();
   for(int i = 0; i < total; i++) {
      ulong ticket = OrderGetTicket(i);
      if(ticket == 0 || !OrderSelect(ticket)) continue;
      long otype = OrderGetInteger(ORDER_TYPE);
      string side = "LONG";
      string kind = "LIMIT";
      if(otype == ORDER_TYPE_BUY_LIMIT)       { side = "LONG";  kind = "LIMIT"; }
      else if(otype == ORDER_TYPE_SELL_LIMIT) { side = "SHORT"; kind = "LIMIT"; }
      else if(otype == ORDER_TYPE_BUY_STOP || otype == ORDER_TYPE_BUY_STOP_LIMIT)   { side = "LONG";  kind = "STOP"; }
      else if(otype == ORDER_TYPE_SELL_STOP || otype == ORDER_TYPE_SELL_STOP_LIMIT) { side = "SHORT"; kind = "STOP"; }
      else continue;

      string bsym = OrderGetString(ORDER_SYMBOL);
      string sym = ToCanonicalSymbol(bsym);
      int digits = (int)SymbolInfoInteger(bsym, SYMBOL_DIGITS);
      if(digits <= 0) digits = 2;
      datetime setupTime = (datetime)OrderGetInteger(ORDER_TIME_SETUP);
      if(StringLen(rows) > 0) StringAdd(rows, ",");
      StringAdd(rows, StringFormat(
         "{\"id\":\"%I64u\",\"symbol\":\"%s\",\"side\":\"%s\",\"orderType\":\"%s\",\"lots\":%.2f,\"price\":%.*f,\"sl\":%.*f,\"tp\":%.*f,\"createdAtUtc\":\"%s\"}",
         ticket, JsonEscape(sym), side, kind,
         OrderGetDouble(ORDER_VOLUME_CURRENT),
         digits, OrderGetDouble(ORDER_PRICE_OPEN),
         digits, OrderGetDouble(ORDER_SL),
         digits, OrderGetDouble(ORDER_TP),
         JsonEscape(FormatUtcIso(setupTime))
      ));
   }
   SendLine("{\"type\":\"orders_snapshot\",\"orders\":[" + rows + "]}");
}

void SendDealsSnapshot(const int daysBack = 90) {
   int clampedDays = MathMax(1, MathMin(daysBack, 1825));
   int maxEmit = (clampedDays <= 95) ? 180 : ((clampedDays <= 370) ? 350 : 600);
   datetime toTime = TimeCurrent() + 86400;
   datetime fromTime = TimeCurrent() - (datetime)((long)clampedDays * 86400);
   if(!HistorySelect(fromTime, toTime)) {
      SendLine("{\"type\":\"deals_snapshot\",\"deals\":[]}");
      return;
   }

   int total = HistoryDealsTotal();
   ulong posIds[];
   double posEntries[];
   int posCount = 0;

   // First pass: capture opening prices by position ID for accurate entry prices
   for(int i = 0; i < total; i++) {
      ulong d = HistoryDealGetTicket(i);
      if(d == 0) continue;
      long entryKind = HistoryDealGetInteger(d, DEAL_ENTRY);
      if(entryKind != DEAL_ENTRY_IN && entryKind != DEAL_ENTRY_INOUT) continue;
      ulong pid = (ulong)HistoryDealGetInteger(d, DEAL_POSITION_ID);
      if(pid == 0) continue;
      int found = -1;
      for(int k = posCount - 1; k >= 0; k--) {
         if(posIds[k] == pid) { found = k; break; }
      }
      if(found < 0) {
         ArrayResize(posIds, posCount + 1, 64);
         ArrayResize(posEntries, posCount + 1, 64);
         posIds[posCount] = pid;
         posEntries[posCount] = HistoryDealGetDouble(d, DEAL_PRICE);
         posCount++;
      }
   }

   // Second pass: collect up to maxEmit most recent closed exit deals (newest first)
   string rows = "";
   int emitted = 0;
   for(int i = total - 1; i >= 0 && emitted < maxEmit; i--) {
      ulong d = HistoryDealGetTicket(i);
      if(d == 0) continue;
      long entryKind = HistoryDealGetInteger(d, DEAL_ENTRY);
      if(entryKind != DEAL_ENTRY_OUT && entryKind != DEAL_ENTRY_INOUT && entryKind != DEAL_ENTRY_OUT_BY) continue;
      long dtype = HistoryDealGetInteger(d, DEAL_TYPE);
      if(dtype != DEAL_TYPE_BUY && dtype != DEAL_TYPE_SELL) continue;

      string bsym = HistoryDealGetString(d, DEAL_SYMBOL);
      if(bsym == "") continue;
      string sym = ToCanonicalSymbol(bsym);
      int digits = (int)SymbolInfoInteger(bsym, SYMBOL_DIGITS);
      if(digits <= 0) digits = 2;

      // Exiting a LONG executes a SELL deal; exiting a SHORT executes a BUY deal
      string side = (dtype == DEAL_TYPE_SELL) ? "LONG" : "SHORT";
      double exitPrice = HistoryDealGetDouble(d, DEAL_PRICE);
      double entryPrice = exitPrice;
      ulong pid = (ulong)HistoryDealGetInteger(d, DEAL_POSITION_ID);
      for(int k = posCount - 1; k >= 0; k--) {
         if(posIds[k] == pid) { entryPrice = posEntries[k]; break; }
      }

      double vol = HistoryDealGetDouble(d, DEAL_VOLUME);
      double netPnl = HistoryDealGetDouble(d, DEAL_PROFIT)
                    + HistoryDealGetDouble(d, DEAL_COMMISSION)
                    + HistoryDealGetDouble(d, DEAL_SWAP);
      double sl = HistoryDealGetDouble(d, DEAL_SL);
      double rMult = 0.0;
      if(sl > 0.0 && MathAbs(entryPrice - sl) > 0.0) {
         double move = (side == "LONG") ? (exitPrice - entryPrice) : (entryPrice - exitPrice);
         rMult = move / MathAbs(entryPrice - sl);
      }
      string note = DealReasonLabel(HistoryDealGetInteger(d, DEAL_REASON));
      string closedIso = FormatUtcIso((datetime)HistoryDealGetInteger(d, DEAL_TIME));

      if(emitted > 0) StringAdd(rows, ",");
      StringAdd(rows, StringFormat(
         "{\"id\":\"mt5-deal-%I64u\",\"symbol\":\"%s\",\"side\":\"%s\",\"lots\":%.2f,\"entry\":%.*f,\"exit\":%.*f,\"realizedPnl\":%.2f,\"rMultiple\":%.2f,\"closedAtUtc\":\"%s\",\"note\":\"%s\"}",
         d, JsonEscape(sym), side, vol,
         digits, entryPrice,
         digits, exitPrice,
         netPnl, rMult,
         JsonEscape(closedIso),
         JsonEscape(note)
      ));
      emitted++;
   }
   SendLine("{\"type\":\"deals_snapshot\",\"deals\":[" + rows + "]}");
}

void PushSymbolTick(const string canon, const string brokerSym, long &lastMsc, const bool force);

void SendHelloAndSnapshot() {
   RefreshBrokerSymbolMap();
   string tname = g_usingPipe ? "NAMED_PIPE" : "LOCAL_TCP";
   string hello = StringFormat(
      "{\"type\":\"hello\",\"protocol\":\"vexel.bridge.v1\",\"ea_version\":\"1.45\",\"transport\":\"%s\",\"login\":\"%I64d\",\"server\":\"%s\"}",
      tname, AccountInfoInteger(ACCOUNT_LOGIN), JsonEscape(AccountInfoString(ACCOUNT_SERVER))
   );
   if(SendLine(hello)) {
      Print("[VexelBridge] Connected via ", tname, " · account #", AccountInfoInteger(ACCOUNT_LOGIN),
            " (", AccountInfoString(ACCOUNT_SERVER), ") · symbols=", g_symbolCount);
      SendSymbolsSnapshot();
      SendAccountState();
      SendPositionsSnapshot();
      SendPendingOrdersSnapshot();
      SendDealsSnapshot(90);
      for(int i = 0; i < g_symbolCount; i++) {
         PushSymbolTick(g_canonSymbols[i], g_brokerSymbols[i], g_lastTickMsc[i], true);
      }
   }
}

bool TryConnect() {
   if(g_connected) return true;
   ulong now = GetTickCount64();
   if(now - g_lastReconnectMs < 1000) return false;
   g_lastReconnectMs = now;

   bool logDiag = (now - g_lastDiagLogMs >= 8000);
   uint pipeErr = 0;
   bool dllAllowed = (TerminalInfoInteger(TERMINAL_DLLS_ALLOWED) != 0);

   if(InpTransport == TRANSPORT_AUTO || InpTransport == TRANSPORT_NAMED_PIPE) {
      if(dllAllowed) {
         long h = CreateFileW(InpPipeName, VEXEL_GENERIC_READ | VEXEL_GENERIC_WRITE, 0, 0, VEXEL_OPEN_EXISTING, 0, 0);
         if(h != VEXEL_BAD_HANDLE) {
            g_pipe = h;
            g_usingPipe = true;
            g_connected = true;
            SendHelloAndSnapshot();
            return true;
         }
         pipeErr = kernel32::GetLastError();
      } else if(logDiag) {
         Print("[VexelBridge] DLL imports disabled in MT5; enable 'Allow DLL imports' for Named Pipe.");
      }
   }

   if(InpTransport == TRANSPORT_AUTO || InpTransport == TRANSPORT_LOCAL_TCP) {
      int sock = SocketCreate();
      if(sock != VEXEL_BAD_HANDLE) {
         if(SocketConnect(sock, InpTcpHost, InpTcpPort, 200)) {
            g_socket = sock;
            g_usingPipe = false;
            g_connected = true;
            SendHelloAndSnapshot();
            return true;
         }
         int tcpErr = ::GetLastError();
         SocketClose(sock);
         if(logDiag) {
            Print("[VexelBridge] Waiting for Vexel desktop app (pipeErr=", pipeErr, ", tcpErr=", tcpErr, ")");
         }
      }
   } else if(logDiag) {
      Print("[VexelBridge] Waiting for Named Pipe ", InpPipeName, " (err=", pipeErr, ")");
   }

   if(logDiag) g_lastDiagLogMs = now;
   return false;
}

void PushSymbolTick(const string canon, const string brokerSym, long &lastMsc, const bool force) {
   MqlTick tick;
   if(!SymbolInfoTick(brokerSym, tick)) return;
   if(!force && tick.time_msc == lastMsc) return;
   MqlRates rates[1];
   if(CopyRates(brokerSym, g_tf, 0, 1, rates) != 1) return;
   lastMsc = tick.time_msc;

   int digits = (int)SymbolInfoInteger(brokerSym, SYMBOL_DIGITS);
   double point = SymbolInfoDouble(brokerSym, SYMBOL_POINT);
   double pipFactor = (digits == 3 || digits == 5 || digits == 2) ? 10.0 : 1.0;
   double spreadPips = (point > 0.0) ? ((tick.ask - tick.bid) / (point * pipFactor)) : 0.0;

   string msg = StringFormat(
      "{\"type\":\"tick\",\"symbol\":\"%s\",\"bid\":%.*f,\"ask\":%.*f,\"spread_pips\":%.2f,\"ts_ms\":%I64d,\"bar\":{\"time\":%I64d,\"open\":%.*f,\"high\":%.*f,\"low\":%.*f,\"close\":%.*f,\"volume\":%I64d}}",
      JsonEscape(brokerSym), digits, tick.bid, digits, tick.ask, spreadPips, tick.time_msc,
      (long)rates[0].time, digits, rates[0].open, digits, rates[0].high, digits, rates[0].low, digits, rates[0].close,
      (long)rates[0].tick_volume
   );
   SendLine(msg);
}

void ReplyOrderErr(const string reqId, const uint code, const string desc) {
   SendLine(StringFormat(
      "{\"type\":\"order_err\",\"req_id\":\"%s\",\"retcode\":%u,\"message\":\"%s\"}",
      JsonEscape(reqId), code, JsonEscape(desc)
   ));
}

void HandleOrderSend(const string line) {
   string reqId   = ExtractJsonString(line, "req_id");
   string canon   = ExtractJsonString(line, "symbol");
   string sym     = ResolveBrokerSymbol(canon);
   string side    = ExtractJsonString(line, "side");
   string otype   = ExtractJsonString(line, "order_type");
   string comment = ExtractJsonString(line, "comment");
   double lots    = ExtractJsonNumber(line, "lots", 0.01);
   double price   = ExtractJsonNumber(line, "price", 0.0);
   double sl      = ExtractJsonNumber(line, "sl", 0.0);
   double tp      = ExtractJsonNumber(line, "tp", 0.0);

   int digits = (int)SymbolInfoInteger(sym, SYMBOL_DIGITS);
   MqlTradeRequest req; MqlTradeResult res;
   ZeroMemory(req); ZeroMemory(res);

   req.symbol       = sym;
   req.volume       = NormalizeDouble(lots, 2);
   req.sl           = (sl > 0.0) ? NormalizeDouble(sl, digits) : 0.0;
   req.tp           = (tp > 0.0) ? NormalizeDouble(tp, digits) : 0.0;
   req.deviation    = InpDeviationPt;
   req.magic        = InpMagicNumber;
   req.comment      = comment;
   req.type_time    = ORDER_TIME_GTC;

   if(otype == "LIMIT") {
      req.action       = TRADE_ACTION_PENDING;
      req.type         = (side == "LONG") ? ORDER_TYPE_BUY_LIMIT : ORDER_TYPE_SELL_LIMIT;
      req.price        = NormalizeDouble(price, digits);
      req.type_filling = ORDER_FILLING_RETURN;
   } else if(otype == "STOP") {
      req.action       = TRADE_ACTION_PENDING;
      req.type         = (side == "LONG") ? ORDER_TYPE_BUY_STOP : ORDER_TYPE_SELL_STOP;
      req.price        = NormalizeDouble(price, digits);
      req.type_filling = ORDER_FILLING_RETURN;
   } else {
      req.action       = TRADE_ACTION_DEAL;
      req.type         = (side == "LONG") ? ORDER_TYPE_BUY : ORDER_TYPE_SELL;
      req.price        = (side == "LONG") ? SymbolInfoDouble(sym, SYMBOL_ASK) : SymbolInfoDouble(sym, SYMBOL_BID);
      req.type_filling = ResolveFillingMode(sym);
   }

   bool ok = OrderSend(req, res) && IsTradeRetcodeOk(res.retcode);
   if(!ok && req.action == TRADE_ACTION_PENDING && res.retcode == TRADE_RETCODE_INVALID_FILL) {
      req.type_filling = ResolveFillingMode(sym);
      ZeroMemory(res);
      ok = OrderSend(req, res) && IsTradeRetcodeOk(res.retcode);
   }
   if(ok) {
      ulong ticket = (res.order > 0) ? res.order : res.deal;
      double fillPrice = (res.price > 0.0) ? res.price : req.price;
      SendLine(StringFormat("{\"type\":\"order_ack\",\"req_id\":\"%s\",\"ticket\":\"%I64u\",\"price\":%.5f,\"lots\":%.2f}", JsonEscape(reqId), ticket, fillPrice, req.volume));
      SendAccountState();
      SendPositionsSnapshot();
      SendPendingOrdersSnapshot();
   } else {
      string errDesc = res.comment != "" ? res.comment : "OrderSend rejected";
      ReplyOrderErr(reqId, res.retcode, StringFormat("%s (ret=%u, price=%.*f)", errDesc, res.retcode, digits, req.price));
   }
}

void HandleOrderCancel(const string line) {
   string reqId = ExtractJsonString(line, "req_id");
   ulong ticket = (ulong)StringToInteger(ExtractJsonString(line, "ticket"));
   if(ticket == 0 || !OrderSelect(ticket)) {
      ReplyOrderErr(reqId, TRADE_RETCODE_INVALID_ORDER, "Pending order ticket not found");
      return;
   }
   MqlTradeRequest req; MqlTradeResult res;
   ZeroMemory(req); ZeroMemory(res);
   req.action = TRADE_ACTION_REMOVE;
   req.order  = ticket;
   if(OrderSend(req, res) && IsTradeRetcodeOk(res.retcode)) {
      SendLine(StringFormat("{\"type\":\"order_ack\",\"req_id\":\"%s\",\"ticket\":\"%I64u\",\"price\":0,\"lots\":0}", JsonEscape(reqId), ticket));
      SendPendingOrdersSnapshot();
   } else {
      ReplyOrderErr(reqId, res.retcode, res.comment != "" ? res.comment : "Cancel pending order failed");
   }
}

void HandlePositionModify(const string line) {
   string reqId = ExtractJsonString(line, "req_id");
   ulong ticket = (ulong)StringToInteger(ExtractJsonString(line, "ticket"));
   if(!PositionSelectByTicket(ticket)) { ReplyOrderErr(reqId, TRADE_RETCODE_POSITION_CLOSED, "Position ticket not found"); return; }
   string sym = PositionGetString(POSITION_SYMBOL);
   int digits = (int)SymbolInfoInteger(sym, SYMBOL_DIGITS);
   double sl = ExtractJsonNumber(line, "sl", 0.0);
   double tp = ExtractJsonNumber(line, "tp", 0.0);

   MqlTradeRequest req; MqlTradeResult res;
   ZeroMemory(req); ZeroMemory(res);
   req.action = TRADE_ACTION_SLTP; req.position = ticket; req.symbol = sym;
   req.sl = (sl > 0.0) ? NormalizeDouble(sl, digits) : 0.0;
   req.tp = (tp > 0.0) ? NormalizeDouble(tp, digits) : 0.0;

   if(OrderSend(req, res) && IsTradeRetcodeOk(res.retcode)) {
      SendLine(StringFormat("{\"type\":\"order_ack\",\"req_id\":\"%s\",\"ticket\":\"%I64u\",\"price\":0,\"lots\":0}", JsonEscape(reqId), ticket));
      SendPositionsSnapshot();
   } else {
      ReplyOrderErr(reqId, res.retcode, res.comment != "" ? res.comment : "Modify SL/TP failed");
   }
}

void HandlePositionClose(const string line) {
   string reqId = ExtractJsonString(line, "req_id");
   ulong ticket = (ulong)StringToInteger(ExtractJsonString(line, "ticket"));
   if(!PositionSelectByTicket(ticket)) { ReplyOrderErr(reqId, TRADE_RETCODE_POSITION_CLOSED, "Position ticket not found"); return; }
   string sym = PositionGetString(POSITION_SYMBOL);
   double openVol = PositionGetDouble(POSITION_VOLUME);
   double reqVol = ExtractJsonNumber(line, "lots", 0.0);
   double closeVol = (reqVol > 0.0 && reqVol < openVol) ? NormalizeDouble(reqVol, 2) : openVol;
   bool isBuy = (PositionGetInteger(POSITION_TYPE) == POSITION_TYPE_BUY);

   MqlTradeRequest req; MqlTradeResult res;
   ZeroMemory(req); ZeroMemory(res);
   req.action = TRADE_ACTION_DEAL; req.position = ticket; req.symbol = sym; req.volume = closeVol;
   req.type = isBuy ? ORDER_TYPE_SELL : ORDER_TYPE_BUY;
   req.price = isBuy ? SymbolInfoDouble(sym, SYMBOL_BID) : SymbolInfoDouble(sym, SYMBOL_ASK);
   req.deviation = InpDeviationPt; req.magic = InpMagicNumber; req.type_filling = ResolveFillingMode(sym);

   if(OrderSend(req, res) && IsTradeRetcodeOk(res.retcode)) {
      SendLine(StringFormat("{\"type\":\"order_ack\",\"req_id\":\"%s\",\"ticket\":\"%I64u\",\"price\":%.5f,\"lots\":%.2f}", JsonEscape(reqId), ticket, res.price > 0.0 ? res.price : req.price, closeVol));
      SendAccountState();
      SendPositionsSnapshot();
      SendDealsSnapshot(90);
   } else {
      ReplyOrderErr(reqId, res.retcode, res.comment != "" ? res.comment : "Close position failed");
   }
}

void HandleHistoryReq(const string line) {
   string reqId      = ExtractJsonString(line, "req_id");
   string canon      = ExtractJsonString(line, "symbol");
   string tfStr      = ExtractJsonString(line, "timeframe");
   int    reqCnt     = (int)ExtractJsonNumber(line, "count", 1500);
   long   beforeTime = (long)ExtractJsonNumber(line, "before_time", 0);
   if(reqCnt < 1) reqCnt = 1;
   if(reqCnt > 5000) reqCnt = 5000;

   string brokerSym = ResolveBrokerSymbol(canon);
   ENUM_TIMEFRAMES tf = ParseTimeframe(tfStr);
   int digits = (int)SymbolInfoInteger(brokerSym, SYMBOL_DIGITS);
   if(digits <= 0) digits = 2;

   MqlRates rates[];
   ArraySetAsSeries(rates, false);
   int copied = (beforeTime > 0)
      ? CopyRates(brokerSym, tf, (datetime)(beforeTime - 1), reqCnt, rates)
      : CopyRates(brokerSym, tf, 0, reqCnt, rates);
   if(copied < 0) copied = 0;

   string out = "";
   StringReserve(out, copied * 96 + 192);
   StringAdd(out, StringFormat(
      "{\"type\":\"history_res\",\"req_id\":\"%s\",\"symbol\":\"%s\",\"timeframe\":\"%s\",\"bars\":[",
      JsonEscape(reqId), JsonEscape(brokerSym), JsonEscape(tfStr)
   ));
   int emitted = 0;
   for(int i = 0; i < copied; i++) {
      if(beforeTime > 0 && (long)rates[i].time >= beforeTime) continue;
      if(emitted > 0) StringAdd(out, ",");
      StringAdd(out, StringFormat(
         "{\"time\":%I64d,\"open\":%.*f,\"high\":%.*f,\"low\":%.*f,\"close\":%.*f,\"volume\":%I64d}",
         (long)rates[i].time,
         digits, rates[i].open,
         digits, rates[i].high,
         digits, rates[i].low,
         digits, rates[i].close,
         (long)rates[i].tick_volume
      ));
      emitted++;
   }
   StringAdd(out, "]}");
   SendLine(out);
}

string FormatCalNumber(const long raw, const uint digits, const ENUM_CALENDAR_EVENT_UNIT unit, const ENUM_CALENDAR_EVENT_MULTIPLIER mult) {
   if(raw == LONG_MIN) return "";
   double v = (double)raw / 1000000.0;
   int d = (digits > 4) ? 4 : (int)digits;
   string num = DoubleToString(v, d);
   string ms = "";
   if(mult == CALENDAR_MULTIPLIER_THOUSANDS) ms = "K";
   else if(mult == CALENDAR_MULTIPLIER_MILLIONS) ms = "M";
   else if(mult == CALENDAR_MULTIPLIER_BILLIONS) ms = "B";
   else if(mult == CALENDAR_MULTIPLIER_TRILLIONS) ms = "T";
   string us = (unit == CALENDAR_UNIT_PERCENT) ? "%" : "";
   return num + ms + us;
}

string CalImpactLabel(const MqlCalendarEvent &ev) {
   if(ev.type == CALENDAR_TYPE_HOLIDAY) return "Holiday";
   if(ev.importance == CALENDAR_IMPORTANCE_HIGH) return "High";
   if(ev.importance == CALENDAR_IMPORTANCE_MODERATE) return "Medium";
   return "Low";
}

void HandleCalendarReq(const string line) {
   string reqId  = ExtractJsonString(line, "req_id");
   string week   = ExtractJsonString(line, "week");
   long   fromTs = (long)ExtractJsonNumber(line, "from_time", 0);
   long   toTs   = (long)ExtractJsonNumber(line, "to_time", 0);
   long   off    = BrokerUtcOffsetSec();
   if(fromTs <= 0) fromTs = (long)TimeGMT() - 86400;
   if(toTs <= fromTs) toTs = fromTs + 7 * 86400;

   MqlCalendarValue vals[];
   ResetLastError();
   int count = CalendarValueHistory(vals, (datetime)(fromTs + off), (datetime)(toTs + off));
   if(count < 0) count = 0;

   string out = "";
   StringReserve(out, count * 160 + 160);
   StringAdd(out, StringFormat(
      "{\"type\":\"calendar_res\",\"req_id\":\"%s\",\"week\":\"%s\",\"events\":[",
      JsonEscape(reqId), JsonEscape(week)
   ));
   int emitted = 0;
   for(int i = 0; i < count; i++) {
      MqlCalendarEvent ev;
      if(!CalendarEventById(vals[i].event_id, ev)) continue;
      MqlCalendarCountry cty;
      string ccy = "";
      if(CalendarCountryById(ev.country_id, cty)) ccy = cty.currency;
      if(ccy == "") continue;
      long prevRaw = (vals[i].revised_prev_value != LONG_MIN) ? vals[i].revised_prev_value : vals[i].prev_value;
      string actStr  = FormatCalNumber(vals[i].actual_value, ev.digits, ev.unit, ev.multiplier);
      string fcstStr = FormatCalNumber(vals[i].forecast_value, ev.digits, ev.unit, ev.multiplier);
      string prevStr = FormatCalNumber(prevRaw, ev.digits, ev.unit, ev.multiplier);
      if(emitted > 0) StringAdd(out, ",");
      StringAdd(out, StringFormat(
         "{\"title\":\"%s\",\"country\":\"%s\",\"date\":\"%s\",\"impact\":\"%s\",\"actual\":\"%s\",\"forecast\":\"%s\",\"previous\":\"%s\"}",
         JsonEscape(ev.name),
         JsonEscape(ccy),
         JsonEscape(FormatUtcIso(vals[i].time)),
         JsonEscape(CalImpactLabel(ev)),
         JsonEscape(actStr),
         JsonEscape(fcstStr),
         JsonEscape(prevStr)
      ));
      emitted++;
   }
   StringAdd(out, "]}");
   SendLine(out);
}

void HandleCommand(const string line) {
   string mtype = ExtractJsonString(line, "type");
   if(mtype == "ping") {
      long seq = (long)ExtractJsonNumber(line, "seq", 0);
      SendLine(StringFormat("{\"type\":\"pong\",\"seq\":%I64d,\"ea_ts_ms\":%I64u}", seq, GetTickCount64()));
   } else if(mtype == "history_req") {
      HandleHistoryReq(line);
   } else if(mtype == "calendar_req") {
      HandleCalendarReq(line);
   } else if(mtype == "order_send") {
      HandleOrderSend(line);
   } else if(mtype == "order_cancel") {
      HandleOrderCancel(line);
   } else if(mtype == "deals_req") {
      int days = (int)ExtractJsonNumber(line, "days", 90);
      SendDealsSnapshot(days);
      SendPendingOrdersSnapshot();
   } else if(mtype == "symbols_req") {
      SendSymbolsSnapshot();
   } else if(mtype == "symbols_search") {
      HandleSymbolsSearch(line);
   } else if(mtype == "position_modify") {
      HandlePositionModify(line);
   } else if(mtype == "position_close") {
      HandlePositionClose(line);
   } else if(mtype == "subscribe") {
      string tfStr = ExtractJsonString(line, "timeframe");
      if(tfStr != "") g_tf = ParseTimeframe(tfStr);
      string reqSyms[];
      if(ParseJsonStringArray(line, "symbols", reqSyms) > 0) {
         ApplySubscribedSymbols(reqSyms);
      }
      for(int i = 0; i < g_symbolCount; i++) {
         g_lastTickMsc[i] = 0;
         PushSymbolTick(g_canonSymbols[i], g_brokerSymbols[i], g_lastTickMsc[i], true);
      }
   }
}

void DrainInbound() {
   if(!g_connected) return;
   uchar buf[];
   if(g_usingPipe) {
      uchar probe[1];
      uint peekRead = 0, avail = 0, left = 0;
      if(PeekNamedPipe(g_pipe, probe, 0, peekRead, avail, left) == 0) {
         DisconnectBridge(StringFormat("pipe closed err=%u", kernel32::GetLastError()));
         return;
      }
      if(avail > 0) {
         ArrayResize(buf, (int)avail);
         uint got = 0;
         if(ReadFile(g_pipe, buf, avail, got, 0) == 0) { DisconnectBridge("pipe read failed"); return; }
         if(got > 0) g_rxBuffer += CharArrayToString(buf, 0, (int)got, CP_UTF8);
      }
   } else {
      uint readable = SocketIsReadable(g_socket);
      if(readable > 0) {
         ArrayResize(buf, (int)readable);
         int got = SocketRead(g_socket, buf, readable, 10);
         if(got > 0) g_rxBuffer += CharArrayToString(buf, 0, got, CP_UTF8);
      }
   }

   int nl = StringFind(g_rxBuffer, "\n");
   while(nl >= 0) {
      string line = StringSubstr(g_rxBuffer, 0, nl);
      g_rxBuffer = StringSubstr(g_rxBuffer, nl + 1);
      if(StringLen(line) > 2) HandleCommand(line);
      nl = StringFind(g_rxBuffer, "\n");
   }
}

int OnInit() {
   g_tf = Period();
   InitDefaultSymbols();
   // Non-blocking OnInit: timer initiates connection so MT5 never cancels init
   EventSetMillisecondTimer(10);
   Print("[VexelBridge] v1.45 initialized on ", _Symbol, " · DLLs=", TerminalInfoInteger(TERMINAL_DLLS_ALLOWED));
   return(INIT_SUCCEEDED);
}

void OnTradeTransaction(const MqlTradeTransaction &trans, const MqlTradeRequest &request, const MqlTradeResult &result) {
   if(!g_connected) return;
   if(trans.type == TRADE_TRANSACTION_DEAL_ADD) {
      SendAccountState();
      SendPositionsSnapshot();
      SendPendingOrdersSnapshot();
      SendDealsSnapshot(90);
   } else if(trans.type == TRADE_TRANSACTION_ORDER_ADD || trans.type == TRADE_TRANSACTION_ORDER_UPDATE || trans.type == TRADE_TRANSACTION_ORDER_DELETE) {
      SendPendingOrdersSnapshot();
   }
}

void OnDeinit(const int reason) {
   EventKillTimer();
   DisconnectBridge(StringFormat("deinit reason=%d", reason));
}

void OnTick() {
   if(!g_connected) return;
   for(int i = 0; i < g_symbolCount; i++) {
      if(g_brokerSymbols[i] == _Symbol) PushSymbolTick(g_canonSymbols[i], g_brokerSymbols[i], g_lastTickMsc[i], true);
   }
   DrainInbound();
}

void OnTimer() {
   if(!g_connected) {
      TryConnect();
      return;
   }
   DrainInbound();
   ulong now = GetTickCount64();
   if(now - g_lastTickPushMs >= 50) {
      g_lastTickPushMs = now;
      for(int i = 0; i < g_symbolCount; i++) {
         PushSymbolTick(g_canonSymbols[i], g_brokerSymbols[i], g_lastTickMsc[i], false);
      }
   }
   if(now - g_lastHeartbeatMs >= 3000) {
      g_lastHeartbeatMs = now;
      SendLine(StringFormat("{\"type\":\"heartbeat\",\"ts_ms\":%I64u}", now));
   }
   if(now - g_lastAccountMs >= 2000) {
      g_lastAccountMs = now;
      SendAccountState();
      SendPositionsSnapshot();
      SendPendingOrdersSnapshot();
   }
}
//+------------------------------------------------------------------+
