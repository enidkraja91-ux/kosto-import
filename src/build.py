import os,sys,json,hashlib
nm='/tmp/build/node_modules/';os.chdir('/tmp/app')
VER=sys.argv[1]
MINSHELL=sys.argv[2] if len(sys.argv)>2 else '1.0.0'
head='<!DOCTYPE html>\n<html lang="sq">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width, initial-scale=1">\n<title>Kosto Importi</title>\n'
inner=open('style.css').read().replace('<style>','').replace('</style>','')
s=head+'<style>'+inner+'</style>\n'+open('body2.html').read()
strip=lambda t:t.split("if(typeof module!=='undefined')")[0]
for k,f in [('/*PDFWORKER*/',nm+'pdfjs-dist/build/pdf.worker.min.js'),('/*PDFJS*/',nm+'pdfjs-dist/build/pdf.min.js'),('/*EXCELJS*/',nm+'exceljs/dist/exceljs.min.js')]: s=s.replace(k,open(f).read(),1)
s=s.replace('/*PARSER*/',strip(open('parser.js').read()),1).replace('/*INVPARSER*/',strip(open('invparser.js').read()),1).replace('/*INVOCR*/',strip(open('invocr.js').read()),1).replace('/*TESSERACT*/',open('/tmp/ocr/node_modules/tesseract.js/dist/tesseract.min.js').read(),1)
s=s.replace("<script>\n\"use strict\";","<script>\n\"use strict\";\nconst APP_VERSION='"+VER+"';",1)
open('KostoImport.html','w').write(s)
b=s.encode()
os.makedirs('/tmp/shell/app/ui',exist_ok=True);open('/tmp/shell/app/ui/index.html','wb').write(b)
meta={'version':VER,'file':'index.html','sha256':hashlib.sha256(b).hexdigest(),'minShell':MINSHELL,'notes':''}
json.dump({'version':VER},open('/tmp/shell/app/ui/version.json','w'))
os.makedirs('/tmp/shell/update',exist_ok=True);open('/tmp/shell/update/index.html','wb').write(b);json.dump(meta,open('/tmp/shell/update/version.json','w'),indent=1)
print('built',VER,len(b))
