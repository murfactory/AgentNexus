import { extractSymbols } from './al-symbols.ts';

const SAMPLE = `
// A sample AL file exercising every v1 symbol type.

codeunit 50100 "Sales Helper"
{
    Access = Public;

    [IntegrationEvent(false, false)]
    local procedure OnBeforePostSalesLine(var SalesHeader: Record "Sales Header"; var SalesLine: Record "Sales Line"; IsBatch: Boolean)
    begin
    end;

    [EventSubscriber(ObjectType::Codeunit, Codeunit::"Sales-Post", 'OnBeforePost', '', false, false)]
    local procedure OnBeforePost(var SalesHeader: Record "Sales Header")
    begin
        DoWork(SalesHeader);
    end;

    procedure DoWork(var SalesHeader: Record "Sales Header"): Boolean
    var
        x: Integer;
    begin
        case x of
            0:
                exit(false);
            1:
                begin
                    if SalesHeader."No." = '' then
                        exit(false);
                end;
            else
                exit(true);
        end;
    end;

    trigger OnRun()
    begin
    end;
}

table 50101 "Sales Extra"
{
    fields
    {
        field(1; "No."; Code[20])
        {
            Caption = 'No.';
            NotBlank = true;

            trigger OnValidate()
            begin
                if "No." = '' then
                    Error('No. cannot be empty');
            end;
        }
        field(10; Amount; Decimal) { Caption = 'Amount'; }
        field(20; "Customer Name"; Text[100])
        {
            FieldClass = FlowField;
            CalcFormula = Lookup(Customer.Name WHERE("No." = FIELD("Customer No.")));
            ObsoleteState = Pending;
            ObsoleteReason = 'Use Customer No. instead';
            ObsoleteTag = '24.0';
        }
    }
    keys
    {
        key(PK; "No.") { Clustered = true; }
        key(ByAmount; Amount) { }
    }
}

enum 50102 "Priority"
{
    Extensible = true;
    value(0; Low) { Caption = 'Low'; }
    value(1; Medium) { Caption = 'Medium'; }
    value(2; "Super High") { Caption = 'Super High'; }
}

tableextension 50103 "Sales Header Ext" extends "Sales Header"
{
    fields
    {
        modify("Sell-to Customer No.")
        {
            Caption = 'Customer Override';
            trigger OnAfterValidate()
            begin
                Message('changed');
            end;
        }
        field(50100; "Custom Flag"; Boolean) { }
    }
}

interface "ISalesPoster"
{
    procedure PostSale(var SalesHeader: Record "Sales Header"): Boolean;
    procedure IsPosted(): Boolean;
}

page 50104 "Sales Extra Card"
{
    PageType = Card;
    SourceTable = "Sales Extra";

    layout
    {
        area(Content)
        {
            field("No."; Rec."No.") { }
            field(Amount; Rec.Amount) { }
        }
    }
    actions
    {
        area(Processing)
        {
            action("Post Document")
            {
                Caption = 'Post';
                trigger OnAction()
                begin
                    Message('posted');
                end;
            }
            group(Navigate)
            {
                action("Customer Card")
                {
                    trigger OnAction()
                    begin
                    end;
                }
            }
        }
    }
}

report 50105 "Sales Summary"
{
    UsageCategory = ReportsAndAnalysis;

    dataset
    {
        dataitem("Customer Loop"; Customer)
        {
            DataItemTableView = SORTING("No.");
            column(CustNo; "No.") { }
            column(CustName; Name) { }

            dataitem("Sales Line Loop"; "Sales Line")
            {
                DataItemLink = "Sell-to Customer No." = FIELD("No.");
                column(Amount; Amount) { }
            }
        }
    }
}
`;

const symbols = extractSymbols(SAMPLE, 'test/sample.al', { bcVersion: '24.3' });

console.log(`Extracted ${symbols.length} symbols:\n`);

const byType = new Map<string, number>();
for (const s of symbols) byType.set(s.type, (byType.get(s.type) ?? 0) + 1);
console.log('By type:', Object.fromEntries(byType));
console.log();

for (const s of symbols) {
    const parent = s.parent ? ` [${s.parent.type} ${s.parent.name}]` : '';
    const id = s.objectId !== undefined ? ` #${s.objectId}` : '';
    console.log(`  - ${s.type.padEnd(18)} ${s.name}${id}${parent}  (L${s.lineStart}-${s.lineEnd})`);
    if (s.signature && s.signature !== `${s.type} ${s.name}`) {
        console.log(`      sig: ${s.signature}`);
    }
    if (s.subscribesTo) {
        console.log(`      subscribes: ${s.subscribesTo.objectType} ${s.subscribesTo.objectName} / ${s.subscribesTo.eventName}`);
    }
    if (s.keyFields) {
        console.log(`      keyFields: ${s.keyFields.join(', ')}${s.keyIsPrimary ? '  [PRIMARY]' : ''}`);
    }
    if (s.obsolete) {
        console.log(`      obsolete: ${s.obsolete.state} / ${s.obsolete.reason} / tag=${s.obsolete.tag}`);
    }
    if (s.dataitemSource) {
        console.log(`      source: ${s.dataitemSource}`);
    }
}
