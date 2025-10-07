/*
 * Libraries
 * # echarts.js (Version 5.4.1)
 * # echartsLangPT-br.js
 * # moment.js
 * # pt-br.js (For Moment)
 * # underscore-min.js
 */

(function (PV) {
  "use strict";

  var definition = {
    typeName: "ihmPie",
    displayName: "IHM Pizza",
    datasourceBehavior: PV.Extensibility.Enums.DatasourceBehaviors.Multiple,
    visObjectType: symbolVis,
    iconUrl: "/Scripts/app/editor/symbols/ext/Icons/PIE.png",
    getDefaultConfig: function () {
      return {
        DataShape: "TimeSeries",
        DataQueryMode: PV.Extensibility.Enums.DataQueryMode.ModePlotValues,
        Height: 300,
        Width: 500,

        // Aparência
        TitleChart: "Gráfico de Pizza",
        TitleShow: true,
        TitleColor: "#333",
        TitleFontSize: 18,
        LegendShow: true,
        SeriesName: "Pizza",
        BackgroundColor: "#ffffff",   // <- fundo branco por padrão
        LabelFontSize: 12,
        LegendFontSize: 12,

        // Pizza
        PieRadius: "55%",               // "55%" ou ["40%","70%"] (donut)
        LabelShow: true,
        LabelFormatter: "{b}: {c} ({d}%)",
        SerieLoadName: "complete",      // complete | element | attribute

        // Export/Toolbox
        ToolBoxShow: false,             // sempre escondido
        ExportType: "png",              // png -> canvas / else -> svg

        // Paleta (fallback; cor por fatia sobrepõe)
        Colors: [
          "#5470c6","#91cc75","#fac858","#ee6666","#73c0de","#3ba272",
          "#fc8452","#9a60b4","#ea7ccc","#2f7ed8","#0d233a","#8bbc21",
          "#910000","#1aadce","#492970","#f28f43","#77a1e5","#c42525",
          "#a6c96a","#4572A7","#AA4643","#89A54E","#80699B","#3D96AE",
          "#DB843D","#92A8CD","#A47D7C"
        ],

        // Dinâmico
        SeriesProperties: [] // [{ Id, label, decimalPlaces, unit, color, labelColor }]
      };
    },
    configOptions: function () {
      return [{ title: "Format Symbol", mode: "format" }];
    },
    inject: ["$http", "$q", "timeProvider"],
    configure: {
      deleteTrace: configDeleteTrace,
      loadName: configLoadName
    },
    supportsCollections: true
  };

  function symbolVis() {}
  PV.deriveVisualizationFromBase(symbolVis);

  // ========================= INIT =========================
  symbolVis.prototype.init = function (scope, elem, $http, $q, timeProvider) {
    scope.runtimeData = scope.runtimeData || {};
    scope.runtimeData.streamList = [];
    scope.config.DataSources = scope.symbol.DataSources;

    constructStreams(scope);

    // container único
    var container = elem.find("#main")[0];
    var uid = "ihmPie_" + Math.random().toString(36).substr(2, 9);
    container.id = uid;

    scope.runtimeData.chartDom = document.getElementById(uid);

    echarts.registerLocale("PT-br", echartsPTbr);
    scope.runtimeData.myChart = echarts.init(
      scope.runtimeData.chartDom,
      null,
      scope.config.ExportType === "png"
        ? { locale: "PT-br" }
        : { renderer: "svg", locale: "PT-br" }
    );

    // handlers do símbolo
    this.onConfigChange = onConfigChange;
    this.onDataUpdate   = onDataUpdate;
    this.onResize       = function(){ scope.runtimeData.myChart && scope.runtimeData.myChart.resize(); };

    // ==================== CONFIG CHANGE ====================
    function onConfigChange(newConfig, oldConfig) {
      if (!newConfig || !oldConfig) return;

      if (!angular.equals(newConfig.DataSources, oldConfig.DataSources)) {
        var added = _.difference(newConfig.DataSources, oldConfig.DataSources);
        if (added.length > 0) {
          getStreams(added).then(function (newstreams) {
            var props = getSeriesProperties(newstreams);
            // se trocou contexto (mesma qtd), substitui; senão concatena
            if (newConfig.DataSources.length === oldConfig.DataSources.length) {
              scope.runtimeData.streamList = newstreams;
              scope.config.SeriesProperties = props;
            } else {
              scope.runtimeData.streamList = scope.runtimeData.streamList.concat(newstreams);
              scope.config.SeriesProperties = scope.config.SeriesProperties.concat(props);
            }
            scope.$root.$broadcast("refreshDataForAllSymbols");
          });
        } else {
          // remoções já são tratadas pelo painel (deleteTrace)
          scope.$root.$broadcast("refreshDataForAllSymbols");
        }
      } else {
        // mudanças cosméticas de config
        renderPie();
      }
    }

    // ====================== DATA UPDATE ======================
    function onDataUpdate(data) {
      if (!data || !data.Data) return;
      if (!scope.runtimeData.streamList || scope.runtimeData.streamList.length === 0) return;

      // garante alinhamento 1:1 entre streams e data.Data pelo índice
      var n = Math.min(scope.runtimeData.streamList.length, data.Data.length);
      for (var i = 0; i < n; i++) {
        var stream = scope.runtimeData.streamList[i];
        var packet = data.Data[i] || {};

        // atualiza metadados quando chegarem
        if (stream.Units === undefined && packet.Units !== undefined) {
          stream.Units = packet.Units;
        }

        stream.chartData = packet.Values || [];
        stream.StartTime = packet.StartTime;
        stream.EndTime   = packet.EndTime;
      }

      renderPie();
    }

    // ====================== PIE RENDER =======================
    function renderPie() {
      var seriesProps = scope.config.SeriesProperties || [];
      var pieData = [];

      scope.runtimeData.streamList.forEach(function (stream, idx) {
        var last = getLastNumeric(stream.chartData, seriesProps[idx]);
        if (last !== null && isFinite(last)) {
          var label = (seriesProps[idx] && seriesProps[idx].label) || stream.OriginalName;
          var color = seriesProps[idx] && seriesProps[idx].color;
          var lblColor = seriesProps[idx] && seriesProps[idx].labelColor;

          var item  = { name: label, value: last };
          if (color)    item.itemStyle = { color: color }; // cor da fatia
          if (lblColor) item.label = Object.assign({}, (item.label || {}), { color: lblColor }); // cor do texto do rótulo

          pieData.push(item);
        }
      });

      var hasData = pieData.length > 0;

      var option = {
        backgroundColor: scope.config.BackgroundColor, // usa exatamente o config
        color: scope.config.Colors, // paleta fallback
        title: {
          show: !!scope.config.TitleShow,
          text: scope.config.TitleChart,
          left: "center",
          textStyle: { color: scope.config.TitleColor, fontSize: scope.config.TitleFontSize }
        },
        tooltip: { trigger: "item", formatter: scope.config.LabelFormatter || "{b}: {c} ({d}%)" },
        legend: {
          show: !!scope.config.LegendShow,
          orient: "vertical",
          left: "left",
          textStyle: { fontSize: scope.config.LegendFontSize || 12 } // tamanho da legenda
        },
        toolbox: {
          show: false, // sempre escondido
          feature: { restore: {}, saveAsImage: {} }
        },
        series: [
          {
            name: scope.config.SeriesName || "Pizza", // nome da série
            type: "pie",
            radius: parsePieRadius(scope.config.PieRadius),
            center: ["50%", "58%"],
            label: {
              show: !!scope.config.LabelShow,
              formatter: scope.config.LabelFormatter || "{b}: {c} ({d}%)",
              fontSize: scope.config.LabelFontSize || 12 // tamanho dos rótulos
            },
            data: pieData,
            animation: false,
            emphasis: { itemStyle: { shadowBlur: 10, shadowOffsetX: 0, shadowColor: "rgba(0,0,0,0.3)" } }
          }
        ],
        graphic: hasData ? undefined : {
          elements: [
            {
              type: "text",
              left: "center",
              top: "middle",
              style: { text: "Sem dados numéricos no período", fontSize: 14, fill: "#666" }
            }
          ]
        }
      };

      // reinit para respeitar o renderer quando o usuário muda ExportType
      if (scope.runtimeData._lastExportType !== scope.config.ExportType) {
        scope.runtimeData._lastExportType = scope.config.ExportType;
        try { scope.runtimeData.myChart && scope.runtimeData.myChart.dispose(); } catch(e){}
        scope.runtimeData.myChart = echarts.init(
          scope.runtimeData.chartDom,
          null,
          scope.config.ExportType === "png"
            ? { locale: "PT-br" }
            : { renderer: "svg", locale: "PT-br" }
        );
      }

      scope.runtimeData.myChart.setOption(option, true);
      scope.runtimeData.myChart.resize();
    }

    // ========================= HELPERS ========================
    function getLastNumeric(values, serieProp) {
      if (!values || !values.length) return null;
      for (var i = values.length - 1; i >= 0; i--) {
        var v = values[i] && values[i].Value;
        var n = coerceNumber(v);
        if (n !== null && isFinite(n)) {
          var dec = serieProp && typeof serieProp.decimalPlaces === "number" ? serieProp.decimalPlaces : null;
          return dec != null ? parseFloat(n.toFixed(dec)) : n;
        }
      }
      return null;
    }

    function coerceNumber(v) {
      if (v == null) return null;
      if (typeof v === "number") return v;
      if (typeof v === "object" && typeof v.Value === "number") return v.Value;
      if (typeof v === "string") {
        var n = parseFloat(v.split(".").join("").replace(",", "."));
        return isNaN(n) ? null : n;
      }
      return null;
    }

    function parsePieRadius(val) {
      if (!val) return "55%";
      if (Array.isArray(val)) return val;
      if (typeof val === "string" && val.trim().startsWith("[")) {
        try { return JSON.parse(val); } catch(e){ return val; }
      }
      return val; // "55%", "60%" etc.
    }
  };

  // ===================== STREAMS & CONFIG =====================
  function constructStreams(scope) {
    getStreams(scope.config.DataSources).then(function (streams) {
      scope.runtimeData.streamList = streams;

      var props = getSeriesProperties(streams);
      if (!scope.config.SeriesProperties || scope.config.SeriesProperties.length === 0) {
        scope.config.SeriesProperties = props;
      } else {
        // garante que novas streams recebam props
        props.forEach(function (p) {
          if (!scope.config.SeriesProperties.some(function (sp) { return sp.Id === p.Id; })) {
            scope.config.SeriesProperties.push(p);
          }
        });
      }

      scope.$root.$broadcast("refreshDataForAllSymbols");
    });
  }

  function getStreams(datasources) {
    var datastreams = _.map(datasources, function (item) {
      item = item ? item.toString() : "";
      var isAttribute = /af:/.test(item);
      var splitItem = item.split("?");

      var path = "";
      if (isAttribute) {
        // AF: af:\\path\to\element|attribute?something?ID
        var joinItem = (splitItem[0] + "?" + splitItem[1]).replace("|", "|#");
        path = joinItem.replace(/af\:(.*)\?{1}.*(\|#.*).*/, "$1$2").replace("|#", "|");
      } else {
        // PI: pi:\\servername\tag?something?\{WebId}
        path = item.replace(/pi\:(\\\\.*)\?{1}.*(\\.*)\?{1}.*/, "$1$2");
      }

      var id = splitItem[2]; // WebId/Item ID
      var label = path.substr(path.lastIndexOf("\\") + 1) || path;

      var elementName = "", attributeName = "";
      if (label.indexOf("|") > -1) {
        elementName   = label.substring(0, label.indexOf("|"));
        attributeName = label.substring(label.indexOf("|") + 1);
      }

      return {
        IsAttribute: isAttribute,
        Path: path,
        Label: label,
        IsSelected: false,
        Id: id,
        chartData: [],
        Units: undefined,
        OriginalName: label,
        ElementName: elementName,
        AttributeName: attributeName
      };
    });

    return Promise.resolve(datastreams);
  }

  function getSeriesProperties(streamList) {
    return streamList.map(function (stream) {
      return {
        Id: stream.Id,
        label: stream.OriginalName, // ajustável via SerieLoadName
        decimalPlaces: 2,
        unit: stream.Units,
        color: null,       // cor da fatia
        labelColor: null   // <- NOVO: cor do texto do rótulo por fatia
      };
    });
  }

  // ======= AÇÕES DO PAINEL (adicionar/remover/renomear) =======
  function configDeleteTrace(scope, index) {
    var ds = scope.symbol.DataSources;
    var streams = scope.runtimeData.streamList;
    var props = scope.config.SeriesProperties;

    if (ds.length > 1) {
      ds.splice(index, 1);
      streams.splice(index, 1);
      props.splice(index, 1);
      scope.$root.$broadcast("refreshDataForAllSymbols");
    }
  }

  function configLoadName(scope) {
    scope.config.SeriesProperties.forEach(function (serie, index) {
      if (scope.config.SerieLoadName === "complete") {
        serie.label = scope.runtimeData.streamList[index].OriginalName;
      } else if (scope.config.SerieLoadName === "element") {
        serie.label = scope.runtimeData.streamList[index].ElementName;
      } else if (scope.config.SerieLoadName === "attribute") {
        serie.label = scope.runtimeData.streamList[index].AttributeName;
      }
    });
  }

  PV.symbolCatalog.register(definition);
})(window.PIVisualization);
